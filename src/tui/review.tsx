import React, { useState } from "react";
import { Box, Text, useInput } from "ink";
import type {
  ClassifiedTicket,
  ClassificationRule,
  Ticket,
} from "../types.js";

type Props = {
  tickets: Ticket[];
  classifications: ClassifiedTicket[];
  rules: Record<string, ClassificationRule>;
  onApprove: (approved: ClassifiedTicket[]) => void;
  onEditRules: () => void;
  onQuit: () => void;
};

// --- Pure helpers ---

const actionColor = (action: string): string => {
  switch (action) {
    case "fix":
      return "green";
    case "duplicate":
      return "yellow";
    case "infra":
      return "cyan";
    case "notabug":
      return "gray";
    default:
      return "magenta";
  }
};

export const cycleAction = (current: string, actions: string[]): string => {
  const idx = actions.indexOf(current);
  return actions[(idx + 1) % actions.length];
};

const toggleInSet = <T,>(set: Set<T>, item: T): Set<T> => {
  const next = new Set(set);
  if (next.has(item)) {
    next.delete(item);
  } else {
    next.add(item);
  }
  return next;
};

export const columnWidths = (
  items: ClassifiedTicket[],
  ticketMap: Map<string, Ticket>,
  actions: string[],
) => ({
  id: Math.max(2, ...items.map((i) => i.ticketId.length)),
  title: Math.min(40, Math.max(5, ...items.map((i) => ticketMap.get(i.ticketId)?.title.length ?? 0))),
  action: Math.max(6, ...actions.map((a) => a.length)),
});

// --- Component ---

export const ReviewTable = ({
  tickets,
  classifications,
  rules,
  onApprove,
  onEditRules,
  onQuit,
}: Props) => {
  const [cursor, setCursor] = useState(0);
  const [items, setItems] = useState<ClassifiedTicket[]>(classifications);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const ticketMap = new Map(tickets.map((t) => [t.id, t]));
  const actions = ["fix", ...Object.keys(rules)];
  const cols = columnWidths(items, ticketMap, actions);

  useInput((input, key) => {
    if (input === "q") {
      onQuit();
      return;
    }

    if (key.upArrow || input === "k") {
      setCursor((c) => Math.max(0, c - 1));
    }

    if (key.downArrow || input === "j") {
      setCursor((c) => Math.min(items.length - 1, c + 1));
    }

    if (key.tab) {
      setItems((prev) =>
        prev.map((item, i) =>
          i === cursor ? { ...item, action: cycleAction(item.action, actions) } : item,
        ),
      );
    }

    if (input === " ") {
      setSkipped((prev) => toggleInSet(prev, items[cursor].ticketId));
    }

    if (input === "r") {
      onEditRules();
      return;
    }

    if (key.return) {
      onApprove(items.filter((item) => !skipped.has(item.ticketId)));
    }
  });

  return (
    <Box flexDirection="column">
      <Text bold>Classification Review</Text>
      <Text dimColor>{tickets.length} tickets classified</Text>
      <Text> </Text>

      <Box>
        <Text dimColor>
          {"  "}
          {"ID".padEnd(cols.id + 2)}
          {"Title".padEnd(cols.title + 2)}
          {"Action".padEnd(cols.action + 2)}
          {"Reason"}
        </Text>
      </Box>

      {items.map((item, i) => {
        const title = (ticketMap.get(item.ticketId)?.title ?? "").slice(0, cols.title);
        const isSkipped = skipped.has(item.ticketId);
        const isCursor = i === cursor;

        return (
          <Box key={item.ticketId}>
            <Text
              color={isSkipped ? "gray" : undefined}
              strikethrough={isSkipped}
              inverse={isCursor}
            >
              {isCursor ? ">" : " "}{" "}
              {item.ticketId.padEnd(cols.id + 2)}
              {title.padEnd(cols.title + 2)}
              <Text color={isSkipped ? "gray" : actionColor(item.action)}>
                {item.action.padEnd(cols.action + 2)}
              </Text>
              {item.reason.slice(0, 50)}
            </Text>
          </Box>
        );
      })}

      <Text> </Text>
      <Text dimColor>
        [Enter] Approve{" "}
        [Tab] Cycle action{" "}
        [Space] Skip/unskip{" "}
        [r] Edit rules{" "}
        [j/k] Navigate{" "}
        [q] Quit
      </Text>
    </Box>
  );
};

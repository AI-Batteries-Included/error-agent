import React from "react";
import { Box, Text, useInput } from "ink";
import Link from "ink-link";
import type { ClassifiedTicket, Ticket, TicketFixStatus } from "../types.js";

type Props = {
  statuses: TicketFixStatus[];
  tickets: Ticket[];
  classifications: ClassifiedTicket[];
  onRerun: () => void;
  onQuit: () => void;
};

export const ResultsView = ({
  statuses,
  tickets,
  classifications,
  onRerun,
  onQuit,
}: Props) => {
  useInput((input) => {
    if (input === "r") {
      onRerun();
      return;
    }
    if (input === "q" || input === "\r") {
      onQuit();
    }
  });

  const ticketMap = new Map(tickets.map((t) => [t.id, t]));

  const fixed = statuses.filter((s) => s.status === "success");
  const failed = statuses.filter((s) => s.status === "failed");
  const nonFix = classifications.filter((c) => c.action !== "fix");

  if (tickets.length === 0) {
    return (
      <Box>
        <Text>No open tickets found. Press [r] to requery or [q] to exit.</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Text bold>Run Complete</Text>
      <Text> </Text>

      {/* Summary */}
      <Box flexDirection="column">
        <Text>
          Total tickets: {tickets.length}
        </Text>
        {fixed.length > 0 && (
          <Text color="green">
            Fixed: {fixed.length}
          </Text>
        )}
        {failed.length > 0 && (
          <Text color="red">
            Failed: {failed.length}
          </Text>
        )}
        {nonFix.length > 0 && (
          <Text dimColor>
            Classified (non-fix): {nonFix.length}
          </Text>
        )}
      </Box>

      {/* PRs */}
      {fixed.some((s) => s.prUrl) && (
        <>
          <Text> </Text>
          <Text bold>Pull Requests</Text>
          {fixed
            .filter((s) => s.prUrl)
            .map((s) => (
              <Box key={s.ticketId} gap={1}>
                <Text>{s.ticketId}</Text>
                <Link url={s.prUrl!}>
                  <Text color="blue">{s.prUrl}</Text>
                </Link>
              </Box>
            ))}
        </>
      )}

      {/* Fix results */}
      {statuses.length > 0 && (
        <>
          <Text> </Text>
          <Text bold>Fix Results</Text>
          {statuses.map((s) => (
            <Box key={s.ticketId} gap={1}>
              <Text color={s.status === "success" ? "green" : "red"}>
                {s.status === "success" ? "+" : "x"}
              </Text>
              <Text>{s.ticketId}</Text>
              <Text dimColor>{s.title.slice(0, 40)}</Text>
              {s.confidence && (
                <Text color="green">[{s.confidence}]</Text>
              )}
              {s.error && (
                <Text color="red">{s.error.slice(0, 50)}</Text>
              )}
            </Box>
          ))}
        </>
      )}

      {/* Classification actions taken */}
      {nonFix.length > 0 && (
        <>
          <Text> </Text>
          <Text bold>Classification Actions</Text>
          {nonFix.map((c) => {
            const ticket = ticketMap.get(c.ticketId);
            return (
              <Box key={c.ticketId} gap={1}>
                <Text dimColor>-</Text>
                <Text>{c.ticketId}</Text>
                <Text color="yellow">{c.action}</Text>
                <Text dimColor>{c.reason.slice(0, 50)}</Text>
              </Box>
            );
          })}
        </>
      )}

      <Text> </Text>
      <Text dimColor>Press [r] to fetch new tickets or [q] to exit</Text>
    </Box>
  );
};

import React, { useState, useEffect, useCallback } from "react";
import { Box, Text, useApp } from "ink";
import Spinner from "ink-spinner";
import type {
  AgentConfig,
  ClassifiedTicket,
  ClassificationRule,
  Ticket,
  TicketFixStatus,
} from "../types.js";
import { classifyTickets } from "../classify.js";
import { fixOne, handleResult, defaultRules, buildComment } from "../agent.js";
import { log } from "../log.js";
import { tmpdir } from "node:os";
import { RuleEditor } from "./rule-editor.js";
import { ReviewTable } from "./review.js";
import { ProgressView } from "./progress.js";
import { ResultsView } from "./results.js";
import { LogPanel, useLogCapture } from "./log-panel.js";

type Phase =
  | "fetching"
  | "rules"
  | "classifying"
  | "reviewing"
  | "fixing"
  | "done";

type Props = {
  config: AgentConfig;
};

// --- Pure helpers ---

export const partition = <T,>(
  items: T[],
  predicate: (item: T) => boolean,
): [T[], T[]] => {
  const yes: T[] = [];
  const no: T[] = [];
  for (const item of items) {
    (predicate(item) ? yes : no).push(item);
  }
  return [yes, no];
};


export const initFixStatuses = (
  toFix: ClassifiedTicket[],
  ticketMap: Map<string, Ticket>,
): TicketFixStatus[] =>
  toFix.map((c) => ({
    ticketId: c.ticketId,
    title: ticketMap.get(c.ticketId)?.title ?? "",
    status: "pending",
  }));

export const updateStatus = (
  prev: TicketFixStatus[],
  ticketId: string,
  patch: Partial<TicketFixStatus>,
): TicketFixStatus[] =>
  prev.map((s) => (s.ticketId === ticketId ? { ...s, ...patch } : s));

const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

// --- Component ---

export const App = ({ config }: Props) => {
  const { exit } = useApp();
  const logs = useLogCapture();
  const [phase, setPhase] = useState<Phase>("fetching");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [rules, setRules] = useState<Record<string, ClassificationRule>>(
    config.classificationRules ?? defaultRules,
  );
  const [classifications, setClassifications] = useState<ClassifiedTicket[]>([]);
  const [fixStatuses, setFixStatuses] = useState<TicketFixStatus[]>([]);
  const [error, setError] = useState<string>();
  const [fetchCount, setFetchCount] = useState(0);

  // Fetch tickets on mount and on rerun
  useEffect(() => {
    if (phase !== "fetching") return;
    const run = async () => {
      try {
        const fetched = await config.tickets.fetchOpenTickets();
        setTickets(fetched);
        if (fetched.length === 0) {
          setPhase("done");
          return;
        }
        if (config.skipClassification) {
          setClassifications(
            fetched.map((t) => ({
              ticketId: t.id,
              action: "fix",
              reason: "Classification skipped",
            })),
          );
          setPhase("reviewing");
        } else if (config.classificationRules) {
          setPhase("classifying");
        } else {
          setPhase("rules");
        }
      } catch (err) {
        setError(errorMessage(err));
        setPhase("done");
      }
    };
    run();
  }, [fetchCount]);

  // Classify when entering that phase
  useEffect(() => {
    if (phase !== "classifying") return;
    const run = async () => {
      try {
        const cwd = config.workDir ?? tmpdir();
        const result = await classifyTickets(tickets, cwd, rules);
        setClassifications(result.tickets);
        setPhase("reviewing");
      } catch (err) {
        setError(errorMessage(err));
        setPhase("done");
      }
    };
    run();
  }, [phase]);

  const handleRerun = useCallback(() => {
    setTickets([]);
    setClassifications([]);
    setFixStatuses([]);
    setError(undefined);
    setPhase("fetching");
    setFetchCount((c) => c + 1);
  }, []);

  const handleRulesDone = useCallback(
    (updatedRules: Record<string, ClassificationRule>) => {
      setRules(updatedRules);
      setPhase("classifying");
    },
    [],
  );

  const applyClassificationActions = async (
    nonFix: ClassifiedTicket[],
    ticketMap: Map<string, Ticket>,
  ) => {
    for (const ct of nonFix) {
      const ticket = ticketMap.get(ct.ticketId);
      if (!ticket) continue;
      const rule = rules[ct.action];
      if (!rule) continue;
      if (config.dryRun) continue;

      const comment = buildComment(rule.comment, ct, ticketMap);
      await config.tickets.postComment(ticket.id, comment);
      if (rule.label) await config.tickets.addLabel(ticket.id, rule.label);
      if (rule.close) await config.tickets.closeTicket(ticket.id);
    }
  };

  const runFix = async (ct: ClassifiedTicket, ticket: Ticket) => {
    setFixStatuses((prev) =>
      updateStatus(prev, ct.ticketId, { status: "running" }),
    );

    if (config.dryRun) {
      setFixStatuses((prev) =>
        updateStatus(prev, ct.ticketId, { status: "success", confidence: "dry-run" }),
      );
      return;
    }

    const result = await fixOne(config, ticket);
    const { prUrl } = await handleResult(config, ticket, result);
    setFixStatuses((prev) =>
      updateStatus(prev, ct.ticketId, {
        status: "success",
        confidence: result.confidence,
        prUrl,
      }),
    );
  };

  const handleFixError = async (ct: ClassifiedTicket, ticket: Ticket, err: unknown) => {
    const message = errorMessage(err);
    log.error("fix failed", { ticketId: ct.ticketId, error: message });

    if (!config.dryRun) {
      await config.tickets.postComment(ticket.id, `Auto-fix failed: ${message}`);
      await config.tickets.addLabel(ticket.id, "auto-fix-failed");
    }

    setFixStatuses((prev) =>
      updateStatus(prev, ct.ticketId, { status: "failed", error: message }),
    );
  };

  const handleApprove = async (approved: ClassifiedTicket[]) => {
    const ticketMap = new Map(tickets.map((t) => [t.id, t]));
    const [toFix, nonFix] = partition(approved, (c) => c.action === "fix");

    await applyClassificationActions(nonFix, ticketMap);

    if (toFix.length === 0) {
      setPhase("done");
      return;
    }

    setFixStatuses(initFixStatuses(toFix, ticketMap));
    setPhase("fixing");

    for (const ct of toFix) {
      const ticket = ticketMap.get(ct.ticketId);
      if (!ticket) continue;
      try {
        await runFix(ct, ticket);
      } catch (err) {
        await handleFixError(ct, ticket, err);
      }
    }

    setPhase("done");
  };

  const renderActivePanel = () => {
    if (error) {
      return <Text color="red">Error: {error}</Text>;
    }

    switch (phase) {
      case "fetching":
        return (
          <Text>
            <Spinner type="dots" />{" "}Fetching open tickets...
          </Text>
        );

      case "rules":
        return (
          <RuleEditor
            rules={rules}
            onDone={handleRulesDone}
            onQuit={exit}
          />
        );

      case "classifying":
        return (
          <Text>
            <Spinner type="dots" />{" "}Classifying {tickets.length} tickets...
          </Text>
        );

      case "reviewing":
        return (
          <ReviewTable
            tickets={tickets}
            classifications={classifications}
            rules={rules}
            onApprove={handleApprove}
            onEditRules={() => setPhase("rules")}
            onQuit={exit}
          />
        );

      case "fixing":
        return <ProgressView statuses={fixStatuses} />;

      case "done":
        return (
          <ResultsView
            statuses={fixStatuses}
            tickets={tickets}
            classifications={classifications}
            onRerun={handleRerun}
            onQuit={exit}
          />
        );
    }
  };

  return (
    <Box flexDirection="column">
      <Box
        flexDirection="column"
        borderStyle="single"
        borderColor="blue"
        paddingX={1}
        minHeight={10}
      >
        {renderActivePanel()}
      </Box>

      <LogPanel logs={logs} />
    </Box>
  );
};

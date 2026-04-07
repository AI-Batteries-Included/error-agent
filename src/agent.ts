import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Confidence, type AgentConfig, type ClassificationRule, type ClassifiedTicket, type FixResult, type Ticket } from "./types.js";
import { buildPrompt } from "./prompt.js";
import { runClaude } from "./claude.js";
import { classifyTickets } from "./classify.js";
import { log } from "./log.js";

export const defaultRules: Record<string, ClassificationRule> = {
  duplicate: {
    description:
      "Same underlying issue as another ticket in this batch. Set `duplicateOf` to the ID of the oldest ticket with the same root cause. Use dedup hashes when present — tickets with the same dedup hash are duplicates even if the titles differ.",
    comment: "Closing as duplicate.\n\n**Reason:** {{reason}}",
    label: "duplicate",
    close: true,
  },
  infra: {
    description:
      "The root cause is infrastructure or environment configuration, not a code bug. Examples: missing environment variables, unreachable databases, DNS failures, expired certificates, misconfigured secrets. These cannot be fixed by changing source code.",
    comment:
      "Classified as infrastructure/environment issue — not fixable in code.\n\n**Reason:** {{reason}}",
    label: "infra",
  },
  notabug: {
    description:
      "Not actionable (expected behavior, user error, already resolved, or insufficient information).",
    comment:
      "Classified as not actionable by auto-triage.\n\n**Reason:** {{reason}}",
    label: "notabug",
  },
};

const toBranchName = (ticket: Ticket): string =>
  `fix/${ticket.id}-${ticket.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;

export const fixOne = async (
  config: AgentConfig,
  ticket: Ticket,
): Promise<FixResult & { dest: string }> => {
  const baseDir = config.workDir ?? tmpdir();
  const dest = await mkdtemp(join(baseDir, `fix-${ticket.id}-`));
  const branch = toBranchName(ticket);

  log.info("cloning repo", { ticketId: ticket.id, dest });
  await config.sourceControl.clone(dest);

  log.info("creating branch", { ticketId: ticket.id, branch });
  await config.sourceControl.createBranch(dest, branch);

  log.info("running claude", { ticketId: ticket.id, maxTurns: config.maxTurns });
  const prompt = buildPrompt(ticket);
  const result = await runClaude(prompt, dest, config.maxTurns);

  log.info("claude completed", {
    ticketId: ticket.id,
    confidence: result.confidence,
    changedFiles: result.changedFiles,
    diagnosis: result.diagnosis,
  });

  return { ...result, ticketId: ticket.id, dest };
};

export const handleResult = async (
  config: AgentConfig,
  ticket: Ticket,
  result: FixResult & { dest: string },
): Promise<{ prUrl?: string }> => {
  const branch = toBranchName(ticket);

  if (result.confidence === Confidence.high && result.changedFiles.length > 0) {
    log.info("pushing fix", { ticketId: ticket.id, branch, changedFiles: result.changedFiles });
    await config.sourceControl.commitAndPush(
      result.dest,
      `fix: ${ticket.title} (${ticket.id})`,
      branch,
    );

    log.info("opening PR", { ticketId: ticket.id, branch });
    const prUrl = await config.sourceControl.openPR({
      title: `fix: ${ticket.title}`,
      body: `Fixes ${ticket.url}\n\n**Diagnosis:** ${result.diagnosis}\n\n**Changed files:**\n${result.changedFiles.map((f) => `- ${f}`).join("\n")}`,
      branch,
      base: "main",
    });
    log.info("PR created", { ticketId: ticket.id, prUrl });

    await config.tickets.postComment(
      ticket.id,
      `Automated fix PR opened: ${prUrl}\n\n**Diagnosis:** ${result.diagnosis}`,
    );
    await config.tickets.addLabel(ticket.id, "auto-fix-pr");
    return { prUrl };
  } else {
    log.info("fix needs human review", {
      ticketId: ticket.id,
      confidence: result.confidence,
      diagnosis: result.diagnosis,
    });
    await config.tickets.postComment(
      ticket.id,
      `Auto-fix attempted but needs human review.\n\n**Confidence:** ${result.confidence}\n**Diagnosis:** ${result.diagnosis}`,
    );
    await config.tickets.addLabel(ticket.id, "needs-human");
    return {};
  }
};

export const buildComment = (
  template: string,
  ct: ClassifiedTicket,
  ticketMap: Map<string, Ticket>,
): string => {
  let comment = template
    .replace("{{reason}}", ct.reason)
    .replace("{{ticketId}}", ct.ticketId);

  if (ct.duplicateOf) {
    const canonical = ticketMap.get(ct.duplicateOf);
    const dupeRef = canonical
      ? `${canonical.id} (${canonical.url})`
      : ct.duplicateOf;
    comment = comment
      .replace("{{duplicateOf}}", dupeRef)
      .replace("Closing as duplicate.", `Closing as duplicate of ${dupeRef}.`);
  }

  return comment;
};

const handleClassification = async (
  config: AgentConfig,
  tickets: Ticket[],
): Promise<Ticket[]> => {
  const rules = config.classificationRules ?? defaultRules;

  log.info("classifying tickets", { count: tickets.length, rules: Object.keys(rules) });
  const cwd = config.workDir ?? tmpdir();
  const result = await classifyTickets(tickets, cwd, rules);
  const ticketMap = new Map(tickets.map((t) => [t.id, t]));
  const toFix: Ticket[] = [];

  for (const ct of result.tickets) {
    const ticket = ticketMap.get(ct.ticketId);
    if (!ticket) {
      log.warn("classification returned unknown ticket", { ticketId: ct.ticketId });
      continue;
    }

    log.info("ticket classified", {
      ticketId: ct.ticketId,
      action: ct.action,
      duplicateOf: ct.duplicateOf,
      reason: ct.reason,
    });

    if (ct.action === "fix") {
      toFix.push(ticket);
      continue;
    }

    const rule = rules[ct.action];
    if (!rule) {
      log.warn("no rule configured for classification", { ticketId: ct.ticketId, action: ct.action });
      continue;
    }

    if (config.dryRun) {
      log.info("[dry-run] would apply classification action", {
        ticketId: ticket.id,
        action: ct.action,
        label: rule.label,
        close: rule.close,
      });
      continue;
    }

    try {
      const comment = buildComment(rule.comment, ct, ticketMap);
      await config.tickets.postComment(ticket.id, comment);
      if (rule.label) await config.tickets.addLabel(ticket.id, rule.label);
      if (rule.close) await config.tickets.closeTicket(ticket.id);

      log.info("classification action applied", {
        ticketId: ticket.id,
        action: ct.action,
        label: rule.label,
        closed: rule.close ?? false,
      });
    } catch (err) {
      log.error("failed to apply classification action", {
        ticketId: ticket.id,
        action: ct.action,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const actionCounts: Record<string, number> = {};
  for (const t of result.tickets) {
    actionCounts[t.action] = (actionCounts[t.action] ?? 0) + 1;
  }

  log.info("classification complete", {
    total: tickets.length,
    toFix: toFix.length,
    ...actionCounts,
  });

  return toFix;
};

export const fixAll = async (config: AgentConfig): Promise<FixResult[]> => {
  log.info("fetching open tickets");
  const allTickets = await config.tickets.fetchOpenTickets();
  log.info("tickets fetched", { count: allTickets.length });

  if (allTickets.length === 0) {
    log.info("no tickets to process");
    return [];
  }

  const tickets = config.skipClassification
    ? allTickets
    : await handleClassification(config, allTickets);

  if (config.dryRun) {
    log.info("dry run complete — skipping fix pipeline", {
      ticketsToFix: tickets.length,
      ticketIds: tickets.map((t) => t.id),
    });
    return [];
  }

  log.info("starting fix pipeline", { ticketsToFix: tickets.length });
  const results: FixResult[] = [];

  for (const ticket of tickets) {
    log.info("processing ticket", { ticketId: ticket.id, title: ticket.title });
    config.onTicketStart?.(ticket);
    try {
      const result = await fixOne(config, ticket);
      await handleResult(config, ticket, result);
      config.onTicketDone?.(ticket, result);
      results.push(result);
      log.info("ticket done", { ticketId: ticket.id, confidence: result.confidence });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown error during auto-fix";
      log.error("ticket failed", { ticketId: ticket.id, error: message });
      try {
        await config.tickets.postComment(
          ticket.id,
          `Auto-fix failed: ${message}`,
        );
        await config.tickets.addLabel(ticket.id, "auto-fix-failed");
      } catch (commentErr) {
        log.error("failed to post failure comment", {
          ticketId: ticket.id,
          error: commentErr instanceof Error ? commentErr.message : String(commentErr),
        });
      }
    }
  }

  log.info("run complete", {
    processed: results.length,
    highConfidence: results.filter((r) => r.confidence === Confidence.high).length,
    lowConfidence: results.filter((r) => r.confidence === Confidence.low).length,
    uncertain: results.filter((r) => r.confidence === Confidence.uncertain).length,
  });

  return results;
};

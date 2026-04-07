import { z } from "zod";
import { runClaudeJson } from "./claude.js";
import type { ClassificationResult, ClassificationRule, Ticket } from "./types.js";
import { log } from "./log.js";

const buildSchema = (rules: Record<string, ClassificationRule>) => {
  const actions = ["fix", ...Object.keys(rules)] as [string, ...string[]];
  return z.object({
    tickets: z.array(
      z.object({
        ticketId: z.string(),
        action: z.enum(actions),
        duplicateOf: z.string().optional(),
        reason: z.string(),
      }),
    ),
  });
};

export const buildClassificationPrompt = (
  tickets: Ticket[],
  rules: Record<string, ClassificationRule>,
): string => {
  const ticketList = tickets
    .map((t) => {
      const parts = [
        `### ${t.id}: ${t.title}`,
        `**URL:** ${t.url}`,
        `**Priority:** ${t.priority} | **State:** ${t.state} | **Created:** ${t.createdAt}`,
      ];
      if (t.labels.length > 0) parts.push(`**Labels:** ${t.labels.join(", ")}`);
      if (t.assignee) parts.push(`**Assignee:** ${t.assignee}`);
      parts.push(`**Description:**\n${t.description}`);
      if (t.comments.length > 0) {
        parts.push(
          `**Comments:**\n${t.comments.map((c) => `> [${c.author}, ${c.createdAt}]: ${c.body}`).join("\n\n")}`,
        );
      }
      return parts.join("\n");
    })
    .join("\n\n---\n\n");

  const actionList = [
    "- **fix** — A unique, actionable code bug that can be fixed by changing source code.",
    ...Object.entries(rules).map(
      ([name, rule]) => `- **${name}** — ${rule.description}`,
    ),
  ].join("\n");

  const validActions = ["fix", ...Object.keys(rules)].join(" | ");

  return `
You are triaging a batch of production error tickets. Your job is to classify each ticket.

## Tickets

${ticketList}

## Instructions

For each ticket, decide one of:
${actionList}

Be aggressive about deduplication. If two tickets have the same stack trace, dedup hash, or root cause, they are duplicates — pick the oldest as canonical.

Output EXACTLY this JSON block:

\`\`\`json
{
  "tickets": [
    {
      "ticketId": "<ticket ID>",
      "action": "${validActions}",
      "duplicateOf": "<ticket ID, only if action is duplicate>",
      "reason": "<one-sentence explanation>"
    }
  ]
}
\`\`\`

Every ticket in the input must appear exactly once in the output.
`.trim();
};

export const classifyTickets = async (
  tickets: Ticket[],
  cwd: string,
  rules: Record<string, ClassificationRule>,
): Promise<ClassificationResult> => {
  if (tickets.length === 0) {
    log.debug("no tickets to classify");
    return { tickets: [] };
  }

  log.info("sending tickets to claude for classification", {
    count: tickets.length,
    ticketIds: tickets.map((t) => t.id),
    actions: ["fix", ...Object.keys(rules)],
  });

  const prompt = buildClassificationPrompt(tickets, rules);
  const schema = buildSchema(rules);
  const { parsed, raw } = await runClaudeJson(prompt, cwd, schema, {
    maxTurns: 1,
    timeoutMs: 5 * 60 * 1000,
  });

  log.debug("classification raw output", { length: raw.length });

  return parsed;
};

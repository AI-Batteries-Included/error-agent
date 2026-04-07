import type { Ticket } from "./types.js";

export const buildPrompt = (ticket: Ticket): string => {
  const parts = [
    `You are fixing a production error. Here is the ticket:`,
    ``,
    `**Title:** ${ticket.title}`,
    `**ID:** ${ticket.id}`,
    `**URL:** ${ticket.url}`,
    `**Priority:** ${ticket.priority} | **State:** ${ticket.state} | **Created:** ${ticket.createdAt}`,
  ];

  if (ticket.labels.length > 0)
    parts.push(`**Labels:** ${ticket.labels.join(", ")}`);
  if (ticket.assignee) parts.push(`**Assignee:** ${ticket.assignee}`);

  parts.push(``, `**Description:**`, ticket.description);

  if (ticket.comments.length > 0) {
    parts.push(
      ``,
      `**Comments:**`,
      ...ticket.comments.map(
        (c) => `> [${c.author}, ${c.createdAt}]: ${c.body}`,
      ),
    );
  }

  parts.push(
    ``,
    `## Instructions`,
    ``,
    `1. Diagnose the root cause of this error from the description, comments, and any stack traces.`,
    `2. Find and fix the bug in the codebase. Make minimal, targeted changes.`,
    `3. Do NOT refactor surrounding code, add new features, or write tests.`,
    `4. After making your fix, output EXACTLY this JSON block as the last thing in your response:`,
    ``,
    "```json",
    `{`,
    `  "diagnosis": "<one-paragraph explanation of the root cause>",`,
    `  "confidence": "<high | low | uncertain>",`,
    `  "changedFiles": ["<list of files you modified>"]`,
    `}`,
    "```",
    ``,
    `Use "high" confidence only when you are certain the fix resolves the error.`,
    `Use "low" if the fix is a best guess.`,
    `Use "uncertain" if you could not identify the root cause.`,
  );

  return parts.join("\n");
};

import { LinearClient } from "@linear/sdk";
import type { Ticket, TicketComment, TicketProvider } from "../types.js";
import { log } from "../log.js";

type LinearProviderOpts = {
  apiKey: string;
  teamId: string;
  projectId?: string;
  labelId?: string;
};

const parseTicketNumber = (ticketId: string): number => {
  const parts = ticketId.split("-");
  const num = parseInt(parts[parts.length - 1], 10);
  if (Number.isNaN(num)) {
    throw new Error(`Invalid ticket ID format: ${ticketId}`);
  }
  return num;
};

export const createLinearProvider = (opts: LinearProviderOpts): TicketProvider => {
  const client = new LinearClient({ apiKey: opts.apiKey });

  return {
    fetchOpenTickets: async () => {
      const filter: Record<string, unknown> = {
        team: { id: { eq: opts.teamId } },
        state: { type: { in: ["triage", "backlog", "unstarted", "started"] } },
      };
      if (opts.projectId) filter.project = { id: { eq: opts.projectId } };
      if (opts.labelId) filter.labels = { some: { id: { eq: opts.labelId } } };

      log.info("fetching linear tickets", {
        teamId: opts.teamId,
        projectId: opts.projectId,
        labelId: opts.labelId,
      });

      const issues = await client.issues({ filter });

      const tickets: Ticket[] = [];
      for (const issue of issues.nodes) {
        const [labels, state, assignee, comments] = await Promise.all([
          issue.labels().then((l) => l.nodes.map((n) => n.name)),
          issue.state?.then((s) => s?.name ?? "Unknown") ?? Promise.resolve("Unknown"),
          issue.assignee?.then((a) => a?.name),
          issue.comments().then((c) =>
            c.nodes.map(
              (comment): TicketComment => ({
                author: comment.body.startsWith("<!--") ? "bot" : "user",
                body: comment.body,
                createdAt: comment.createdAt.toISOString(),
              }),
            ),
          ),
        ]);

        tickets.push({
          id: issue.identifier,
          title: issue.title,
          description: issue.description ?? "",
          url: issue.url,
          labels,
          priority: issue.priorityLabel,
          state,
          assignee: assignee ?? undefined,
          createdAt: issue.createdAt.toISOString(),
          comments,
        });
      }

      log.info("linear tickets fetched", {
        count: tickets.length,
        ticketIds: tickets.map((t) => t.id),
      });

      return tickets;
    },

    postComment: async (ticketId, comment) => {
      log.debug("posting linear comment", { ticketId });
      const issues = await client.issues({
        filter: { number: { eq: parseTicketNumber(ticketId) } },
      });
      const issue = issues.nodes[0];
      if (issue) {
        await client.createComment({ issueId: issue.id, body: comment });
        log.info("linear comment posted", { ticketId });
      } else {
        log.warn("linear issue not found for comment", { ticketId });
      }
    },

    addLabel: async (ticketId, label) => {
      log.debug("adding linear label", { ticketId, label });
      const issues = await client.issues({
        filter: { number: { eq: parseTicketNumber(ticketId) } },
      });
      const issue = issues.nodes[0];
      if (!issue) {
        log.warn("linear issue not found for label", { ticketId, label });
        return;
      }

      const labels = await client.issueLabels({
        filter: { name: { eq: label } },
      });
      let labelNode = labels.nodes[0];
      if (!labelNode) {
        log.info("creating linear label", { label, teamId: opts.teamId });
        const created = await client.createIssueLabel({
          name: label,
          teamId: opts.teamId,
        });
        const payload = await created;
        const createdLabel = await payload.issueLabel;
        if (!createdLabel) {
          log.error("failed to create linear label", { label });
          return;
        }
        labelNode = createdLabel;
      }
      const existing = await issue.labels();
      const existingIds = new Set(existing.nodes.map((l) => l.id));
      if (existingIds.has(labelNode.id)) {
        log.debug("label already present, skipping", { ticketId, label });
        return;
      }
      const labelIds = [...existingIds, labelNode.id];
      await client.updateIssue(issue.id, { labelIds });
      log.info("linear label added", { ticketId, label });
    },

    closeTicket: async (ticketId) => {
      log.debug("closing linear ticket", { ticketId });
      const issues = await client.issues({
        filter: { number: { eq: parseTicketNumber(ticketId) } },
      });
      const issue = issues.nodes[0];
      if (!issue) {
        log.warn("linear issue not found for close", { ticketId });
        return;
      }

      const team = await client.team(opts.teamId);
      const states = await team.states();
      const closeState =
        states.nodes.find((s) => s.type === "canceled") ??
        states.nodes.find((s) => s.type === "completed");
      if (closeState) {
        await client.updateIssue(issue.id, { stateId: closeState.id });
        log.info("linear ticket closed", { ticketId, state: closeState.name, stateId: closeState.id });
      } else {
        log.warn("no canceled or completed state found for team", { teamId: opts.teamId });
      }
    },
  };
};

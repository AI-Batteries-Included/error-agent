import { describe, it, expect, vi } from "vitest";

const mockIssues = vi.fn();
const mockCreateComment = vi.fn();
const mockIssueLabels = vi.fn();
const mockCreateIssueLabel = vi.fn();
const mockUpdateIssue = vi.fn();
const mockTeam = vi.fn();

vi.mock("@linear/sdk", () => ({
  LinearClient: vi.fn().mockImplementation(() => ({
    issues: mockIssues,
    createComment: mockCreateComment,
    issueLabels: mockIssueLabels,
    createIssueLabel: mockCreateIssueLabel,
    updateIssue: mockUpdateIssue,
    team: mockTeam,
  })),
}));

import { createLinearProvider } from "./linear.js";

const provider = createLinearProvider({
  apiKey: "test-key",
  teamId: "team-1",
  projectId: "proj-1",
  labelId: "label-1",
});

describe("LinearProvider", () => {
  const mockIssueNode = (overrides?: Record<string, unknown>) => ({
    identifier: "ENG-42",
    title: "Crash on login",
    description: "Stack trace...",
    url: "https://linear.app/ENG-42",
    priorityLabel: "High",
    createdAt: new Date("2026-03-15T00:00:00Z"),
    labels: vi.fn().mockResolvedValue({ nodes: [{ name: "bug" }] }),
    state: Promise.resolve({ name: "In Progress" }),
    assignee: Promise.resolve({ name: "Alice" }),
    comments: vi.fn().mockResolvedValue({
      nodes: [
        { body: "Saw this in prod", createdAt: new Date("2026-03-15T10:00:00Z") },
      ],
    }),
    ...overrides,
  });

  describe("fetchOpenTickets", () => {
    it("returns mapped tickets with comments, labels, and metadata", async () => {
      mockIssues.mockResolvedValue({ nodes: [mockIssueNode()] });

      const tickets = await provider.fetchOpenTickets();

      expect(tickets).toHaveLength(1);
      expect(tickets[0].id).toBe("ENG-42");
      expect(tickets[0].labels).toEqual(["bug"]);
      expect(tickets[0].priority).toBe("High");
      expect(tickets[0].state).toBe("In Progress");
      expect(tickets[0].assignee).toBe("Alice");
      expect(tickets[0].comments).toHaveLength(1);
      expect(tickets[0].comments[0].body).toBe("Saw this in prod");
    });

    it("handles tickets with no description", async () => {
      mockIssues.mockResolvedValue({
        nodes: [mockIssueNode({ description: null })],
      });

      const tickets = await provider.fetchOpenTickets();
      expect(tickets[0].description).toBe("");
    });

    it("handles unassigned tickets", async () => {
      mockIssues.mockResolvedValue({
        nodes: [mockIssueNode({ assignee: Promise.resolve(null) })],
      });

      const tickets = await provider.fetchOpenTickets();
      expect(tickets[0].assignee).toBeUndefined();
    });
  });

  describe("postComment", () => {
    it("finds issue and creates comment", async () => {
      mockIssues.mockResolvedValue({
        nodes: [{ id: "uuid-42", identifier: "ENG-42" }],
      });
      mockCreateComment.mockResolvedValue({});

      await provider.postComment("ENG-42", "Fixed it");

      expect(mockCreateComment).toHaveBeenCalledWith({
        issueId: "uuid-42",
        body: "Fixed it",
      });
    });
  });

  describe("addLabel", () => {
    it("finds or creates label and updates issue", async () => {
      mockIssues.mockResolvedValue({
        nodes: [
          {
            id: "uuid-42",
            labels: vi.fn().mockResolvedValue({ nodes: [{ id: "existing-label" }] }),
          },
        ],
      });
      mockIssueLabels.mockResolvedValue({
        nodes: [{ id: "auto-fix-label", name: "auto-fix-pr" }],
      });

      await provider.addLabel("ENG-42", "auto-fix-pr");

      expect(mockUpdateIssue).toHaveBeenCalledWith("uuid-42", {
        labelIds: ["existing-label", "auto-fix-label"],
      });
    });
  });

  describe("closeTicket", () => {
    it("transitions issue to canceled state", async () => {
      mockIssues.mockResolvedValue({
        nodes: [{ id: "uuid-42", identifier: "ENG-42" }],
      });
      mockTeam.mockResolvedValue({
        states: vi.fn().mockResolvedValue({
          nodes: [
            { type: "started", id: "state-started" },
            { type: "canceled", id: "state-canceled" },
          ],
        }),
      });

      await provider.closeTicket("ENG-42");

      expect(mockUpdateIssue).toHaveBeenCalledWith("uuid-42", {
        stateId: "state-canceled",
      });
    });
  });
});

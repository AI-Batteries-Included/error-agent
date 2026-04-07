import { describe, it, expect, vi } from "vitest";
import { fixAll } from "../../src/agent.js";
import type {
  AgentConfig,
  SourceControlProvider,
  TicketProvider,
} from "../../src/types.js";
import { makeTicket } from "../fixtures.js";

vi.mock("../../src/claude.js", () => ({
  runClaude: vi
    .fn()
    .mockResolvedValueOnce({
      ticketId: "",
      diagnosis: "Missing null check on user.addresses",
      confidence: "high" as const,
      changedFiles: ["src/models/user.ts"],
      raw: "...",
    })
    .mockResolvedValueOnce({
      ticketId: "",
      diagnosis: "Unknown cause",
      confidence: "uncertain" as const,
      changedFiles: [],
      raw: "...",
    }),
  runClaudeJson: vi.fn(),
}));

vi.mock("../../src/classify.js", () => ({
  classifyTickets: vi.fn(),
}));

const tickets = [
  makeTicket({
    id: "ENG-100",
    title: "NPE in user addresses",
    description: "TypeError: Cannot read property 'map' of undefined",
    url: "https://linear.app/ENG-100",
  }),
  makeTicket({
    id: "ENG-101",
    title: "Intermittent 500 on /api/health",
    description: "Sporadic 500 errors on health endpoint",
    url: "https://linear.app/ENG-101",
  }),
];

const calls: string[] = [];

const recordVoid =
  (name: string) =>
  (..._args: unknown[]): Promise<void> => {
    calls.push(name);
    return Promise.resolve();
  };

const recordPR =
  (..._args: unknown[]): Promise<string> => {
    calls.push("openPR");
    return Promise.resolve("https://github.com/org/repo/pull/99");
  };

const ticketProvider: TicketProvider = {
  fetchOpenTickets: vi.fn().mockResolvedValue(tickets),
  postComment: vi.fn(recordVoid("postComment")),
  addLabel: vi.fn(recordVoid("addLabel")),
  closeTicket: vi.fn(recordVoid("closeTicket")),
};

const scProvider: SourceControlProvider = {
  clone: vi.fn(recordVoid("clone")),
  createBranch: vi.fn(recordVoid("createBranch")),
  commitAndPush: vi.fn(recordVoid("commitAndPush")),
  openPR: vi.fn(recordPR),
};

describe("integration: full pipeline", () => {
  it("processes tickets in order with correct orchestration", async () => {
    calls.length = 0;

    const config: AgentConfig = {
      tickets: ticketProvider,
      sourceControl: scProvider,
      repoUrl: "https://github.com/org/repo.git",
      workDir: "/tmp",
      skipClassification: true,
    };

    const results = await fixAll(config);

    // Both tickets processed
    expect(results).toHaveLength(2);

    // First ticket: high confidence → PR opened
    expect(results[0].ticketId).toBe("ENG-100");
    expect(results[0].confidence).toBe("high");

    // Second ticket: uncertain → needs-human
    expect(results[1].ticketId).toBe("ENG-101");
    expect(results[1].confidence).toBe("uncertain");

    // Verify orchestration order for first ticket
    const firstTicketCalls = calls.slice(0, 6);
    expect(firstTicketCalls).toEqual([
      "clone",
      "createBranch",
      // claude runs (mocked)
      "commitAndPush",
      "openPR",
      "postComment",
      "addLabel",
    ]);

    // Second ticket: no commit/push/PR, just comment + label
    expect(scProvider.commitAndPush).toHaveBeenCalledTimes(1);
    expect(scProvider.openPR).toHaveBeenCalledTimes(1);
    expect(ticketProvider.postComment).toHaveBeenCalledTimes(2);

    // Verify second ticket got needs-human label
    expect(ticketProvider.addLabel).toHaveBeenCalledWith("ENG-101", "needs-human");
  });
});

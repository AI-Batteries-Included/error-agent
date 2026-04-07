import { describe, it, expect, vi } from "vitest";
import { fixAll, fixOne, handleResult } from "./agent.js";
import {
  Confidence,
  type AgentConfig,
  type SourceControlProvider,
  type TicketProvider,
} from "./types.js";
import { makeTicket } from "../test/fixtures.js";

vi.mock("./claude.js", () => ({
  runClaude: vi.fn().mockResolvedValue({
    ticketId: "",
    diagnosis: "Null pointer on user.name",
    confidence: "high",
    changedFiles: ["src/user.ts"],
    raw: "...",
  }),
  runClaudeJson: vi.fn(),
}));

vi.mock("./classify.js", () => ({
  classifyTickets: vi.fn(),
}));

const makeTicketProvider = (): TicketProvider => ({
  fetchOpenTickets: vi.fn().mockResolvedValue([makeTicket()]),
  postComment: vi.fn().mockResolvedValue(undefined),
  addLabel: vi.fn().mockResolvedValue(undefined),
  closeTicket: vi.fn().mockResolvedValue(undefined),
});

const makeSourceControlProvider = (): SourceControlProvider => ({
  clone: vi.fn().mockResolvedValue(undefined),
  createBranch: vi.fn().mockResolvedValue(undefined),
  commitAndPush: vi.fn().mockResolvedValue(undefined),
  openPR: vi.fn().mockResolvedValue("https://github.com/org/repo/pull/1"),
});

const makeConfig = (
  overrides?: Partial<AgentConfig>,
): AgentConfig => ({
  tickets: makeTicketProvider(),
  sourceControl: makeSourceControlProvider(),
  repoUrl: "https://github.com/org/repo.git",
  workDir: "/tmp",
  skipClassification: true,
  ...overrides,
});

describe("fixOne", () => {
  it("clones repo, creates branch, and runs claude", async () => {
    const config = makeConfig();
    const ticket = makeTicket();

    const result = await fixOne(config, ticket);

    expect(config.sourceControl.clone).toHaveBeenCalled();
    expect(config.sourceControl.createBranch).toHaveBeenCalled();
    expect(result.ticketId).toBe("ENG-42");
    expect(result.confidence).toBe(Confidence.high);
  });
});

describe("handleResult", () => {
  it("opens a PR and comments for high confidence results", async () => {
    const config = makeConfig();
    const ticket = makeTicket();
    const result = {
      ticketId: "ENG-42",
      diagnosis: "Missing null check",
      confidence: Confidence.high,
      changedFiles: ["src/user.ts"],
      dest: "/tmp/fix-ENG-42-xyz",
    };

    await handleResult(config, ticket, result);

    expect(config.sourceControl.commitAndPush).toHaveBeenCalledWith(
      "/tmp/fix-ENG-42-xyz",
      expect.any(String),
      expect.any(String),
    );
    expect(config.sourceControl.openPR).toHaveBeenCalled();
    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      expect.stringContaining("PR opened"),
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "auto-fix-pr");
  });

  it("comments needs-human for low confidence results", async () => {
    const config = makeConfig();
    const ticket = makeTicket();
    const result = {
      ticketId: "ENG-42",
      diagnosis: "Not sure about the root cause",
      confidence: Confidence.low,
      changedFiles: [] as string[],
      dest: "/tmp/fix-ENG-42-xyz",
    };

    await handleResult(config, ticket, result);

    expect(config.sourceControl.commitAndPush).not.toHaveBeenCalled();
    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      expect.stringContaining("needs human"),
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "needs-human");
  });

  it("comments needs-human for uncertain results", async () => {
    const config = makeConfig();
    const ticket = makeTicket();
    const result = {
      ticketId: "ENG-42",
      diagnosis: "Could not identify cause",
      confidence: Confidence.uncertain,
      changedFiles: [] as string[],
      dest: "/tmp/fix-ENG-42-xyz",
    };

    await handleResult(config, ticket, result);

    expect(config.sourceControl.commitAndPush).not.toHaveBeenCalled();
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "needs-human");
  });
});

describe("fixAll", () => {
  it("processes all tickets and returns results", async () => {
    const config = makeConfig();
    const results = await fixAll(config);

    expect(config.tickets.fetchOpenTickets).toHaveBeenCalled();
    expect(results).toHaveLength(1);
    expect(results[0].ticketId).toBe("ENG-42");
  });

  it("calls onTicketStart and onTicketDone callbacks", async () => {
    const onTicketStart = vi.fn();
    const onTicketDone = vi.fn();
    const config = makeConfig({ onTicketStart, onTicketDone });

    await fixAll(config);

    expect(onTicketStart).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ENG-42" }),
    );
    expect(onTicketDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ENG-42" }),
      expect.objectContaining({ ticketId: "ENG-42" }),
    );
  });

  it("posts error comment when fixOne throws", async () => {
    const { runClaude } = await import("./claude.js");
    vi.mocked(runClaude).mockRejectedValueOnce(new Error("Claude timed out"));

    const config = makeConfig();
    const results = await fixAll(config);

    expect(results).toHaveLength(0);
    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      expect.stringContaining("Claude timed out"),
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith(
      "ENG-42",
      "auto-fix-failed",
    );
  });
});

describe("fixAll with classification", () => {
  it("skips duplicates and closes them", async () => {
    const { classifyTickets } = await import("./classify.js");
    const dupeTicket = makeTicket({ id: "ENG-43", title: "Same NPE again" });

    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        { ticketId: "ENG-42", action: "fix", reason: "Unique bug" },
        {
          ticketId: "ENG-43",
          action: "duplicate",
          duplicateOf: "ENG-42",
          reason: "Same root cause as ENG-42",
        },
      ],
    });

    const tickets = makeTicketProvider();
    tickets.fetchOpenTickets = vi
      .fn()
      .mockResolvedValue([makeTicket(), dupeTicket]);

    const config = makeConfig({
      tickets,
      skipClassification: false,
    });

    const results = await fixAll(config);

    expect(results).toHaveLength(1);
    expect(results[0].ticketId).toBe("ENG-42");
    expect(tickets.postComment).toHaveBeenCalledWith(
      "ENG-43",
      expect.stringContaining("duplicate of ENG-42"),
    );
    expect(tickets.addLabel).toHaveBeenCalledWith("ENG-43", "duplicate");
    expect(tickets.closeTicket).toHaveBeenCalledWith("ENG-43");
  });

  it("labels notabug tickets without fixing", async () => {
    const { classifyTickets } = await import("./classify.js");

    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        {
          ticketId: "ENG-42",
          action: "notabug",
          reason: "Expected behavior",
        },
      ],
    });

    const config = makeConfig({ skipClassification: false });
    const results = await fixAll(config);

    expect(results).toHaveLength(0);
    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      expect.stringContaining("not actionable"),
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "notabug");
    expect(config.tickets.closeTicket).not.toHaveBeenCalled();
  });
});

describe("fixAll with custom classificationRules", () => {
  it("uses custom rules for comment, label, and close", async () => {
    const { classifyTickets } = await import("./classify.js");

    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        {
          ticketId: "ENG-42",
          action: "infra",
          reason: "Missing DATABASE_URL",
        },
      ],
    });

    const config = makeConfig({
      skipClassification: false,
      classificationRules: {
        infra: {
          description: "Infrastructure issue",
          comment: "Infra issue: {{reason}}",
          label: "ops-team",
          close: true,
        },
      },
    });

    await fixAll(config);

    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      "Infra issue: Missing DATABASE_URL",
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "ops-team");
    expect(config.tickets.closeTicket).toHaveBeenCalledWith("ENG-42");
  });

  it("supports user-defined classification types", async () => {
    const { classifyTickets } = await import("./classify.js");

    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        {
          ticketId: "ENG-42",
          action: "flaky-test",
          reason: "Test passes on retry",
        },
      ],
    });

    const config = makeConfig({
      skipClassification: false,
      classificationRules: {
        "flaky-test": {
          description: "A flaky test that passes on retry.",
          comment: "Marked as flaky test: {{reason}}",
          label: "flaky",
        },
      },
    });

    await fixAll(config);

    expect(config.tickets.postComment).toHaveBeenCalledWith(
      "ENG-42",
      "Marked as flaky test: Test passes on retry",
    );
    expect(config.tickets.addLabel).toHaveBeenCalledWith("ENG-42", "flaky");
    expect(config.tickets.closeTicket).not.toHaveBeenCalled();
  });

  it("expands {{duplicateOf}} in comment template", async () => {
    const { classifyTickets } = await import("./classify.js");

    const dupeTicket = makeTicket({ id: "ENG-43", title: "Same crash" });
    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        {
          ticketId: "ENG-43",
          action: "duplicate",
          duplicateOf: "ENG-42",
          reason: "Same root cause",
        },
      ],
    });

    const tickets = makeTicketProvider();
    tickets.fetchOpenTickets = vi
      .fn()
      .mockResolvedValue([makeTicket(), dupeTicket]);

    const config = makeConfig({
      tickets,
      skipClassification: false,
      classificationRules: {
        duplicate: {
          description: "Duplicate ticket",
          comment: "Duplicate of {{duplicateOf}}. Reason: {{reason}}",
          label: "dupe",
        },
      },
    });

    await fixAll(config);

    expect(tickets.postComment).toHaveBeenCalledWith(
      "ENG-43",
      "Duplicate of ENG-42 (https://linear.app/ENG-42). Reason: Same root cause",
    );
    expect(tickets.addLabel).toHaveBeenCalledWith("ENG-43", "dupe");
    expect(tickets.closeTicket).not.toHaveBeenCalled();
  });
});

describe("fixAll with dryRun", () => {
  it("fetches and classifies but does not fix, comment, or close", async () => {
    const { classifyTickets } = await import("./classify.js");

    vi.mocked(classifyTickets).mockResolvedValue({
      tickets: [
        { ticketId: "ENG-42", action: "fix", reason: "Real bug" },
        {
          ticketId: "ENG-43",
          action: "duplicate",
          duplicateOf: "ENG-42",
          reason: "Same issue",
        },
      ],
    });

    const dupeTicket = makeTicket({ id: "ENG-43", title: "Same NPE again" });
    const tickets = makeTicketProvider();
    tickets.fetchOpenTickets = vi
      .fn()
      .mockResolvedValue([makeTicket(), dupeTicket]);

    const config = makeConfig({
      tickets,
      skipClassification: false,
      dryRun: true,
    });

    const results = await fixAll(config);

    expect(results).toHaveLength(0);
    expect(config.sourceControl.clone).not.toHaveBeenCalled();
    expect(tickets.postComment).not.toHaveBeenCalled();
    expect(tickets.addLabel).not.toHaveBeenCalled();
    expect(tickets.closeTicket).not.toHaveBeenCalled();
  });
});

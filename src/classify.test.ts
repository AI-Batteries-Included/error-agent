import { describe, it, expect, vi } from "vitest";
import { buildClassificationPrompt, classifyTickets } from "./classify.js";
import { defaultRules } from "./agent.js";
import { makeTicket } from "../test/fixtures.js";

vi.mock("./claude.js", () => ({
  runClaudeJson: vi.fn().mockResolvedValue({
    parsed: {
      tickets: [
        { ticketId: "ENG-1", action: "fix", reason: "Unique NPE" },
        {
          ticketId: "ENG-2",
          action: "duplicate",
          duplicateOf: "ENG-1",
          reason: "Same trace",
        },
        {
          ticketId: "ENG-3",
          action: "notabug",
          reason: "Expected behavior",
        },
      ],
    },
    raw: "...",
  }),
}));

const tickets = [
  makeTicket({
    id: "ENG-1",
    title: "NPE in user service",
    description: "TypeError at UserService.getUser line 42",
    url: "https://linear.app/ENG-1",
    labels: ["bug"],
    comments: [
      { author: "user", body: "Saw this in prod logs", createdAt: "2026-03-15T10:00:00Z" },
    ],
  }),
  makeTicket({
    id: "ENG-2",
    title: "User service crash",
    description: "TypeError at UserService.getUser line 42",
    url: "https://linear.app/ENG-2",
  }),
  makeTicket({
    id: "ENG-3",
    title: "404 on deleted resource",
    description: "GET /api/items/123 returns 404",
    url: "https://linear.app/ENG-3",
  }),
];

describe("buildClassificationPrompt", () => {
  it("includes all ticket IDs and titles", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    for (const t of tickets) {
      expect(prompt).toContain(t.id);
      expect(prompt).toContain(t.title);
    }
  });

  it("includes ticket descriptions", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("UserService.getUser line 42");
    expect(prompt).toContain("GET /api/items/123");
  });

  it("includes comments in prompt", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("Saw this in prod logs");
  });

  it("includes labels and priority", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("bug");
    expect(prompt).toContain("High");
  });

  it("includes fix and all rule names as action types", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("**fix**");
    expect(prompt).toContain("**duplicate**");
    expect(prompt).toContain("**infra**");
    expect(prompt).toContain("**notabug**");
  });

  it("includes rule descriptions in prompt", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("infrastructure or environment configuration");
    expect(prompt).toContain("Not actionable");
  });

  it("instructs dedup hash matching", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("dedup hash");
  });

  it("asks for duplicateOf field", () => {
    const prompt = buildClassificationPrompt(tickets, defaultRules);
    expect(prompt).toContain("duplicateOf");
  });

  it("includes custom rule names in prompt", () => {
    const customRules = {
      "flaky-test": {
        description: "A flaky test that passes on retry.",
        comment: "Flaky: {{reason}}",
        label: "flaky",
      },
    };
    const prompt = buildClassificationPrompt(tickets, customRules);
    expect(prompt).toContain("**flaky-test**");
    expect(prompt).toContain("flaky test that passes on retry");
    expect(prompt).toContain("fix | flaky-test");
  });
});

describe("classifyTickets", () => {
  it("returns classification result from claude", async () => {
    const result = await classifyTickets(tickets, "/tmp", defaultRules);

    expect(result.tickets).toHaveLength(3);
    expect(result.tickets[0]).toEqual({
      ticketId: "ENG-1",
      action: "fix",
      reason: "Unique NPE",
    });
    expect(result.tickets[1]).toEqual({
      ticketId: "ENG-2",
      action: "duplicate",
      duplicateOf: "ENG-1",
      reason: "Same trace",
    });
    expect(result.tickets[2]).toEqual({
      ticketId: "ENG-3",
      action: "notabug",
      reason: "Expected behavior",
    });
  });

  it("returns empty result for empty ticket list", async () => {
    const result = await classifyTickets([], "/tmp", defaultRules);
    expect(result.tickets).toEqual([]);
  });
});

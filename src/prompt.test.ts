import { describe, it, expect } from "vitest";
import { buildPrompt } from "./prompt.js";
import { makeTicket } from "../test/fixtures.js";

const ticket = makeTicket({
  id: "ENG-123",
  title: "TypeError: Cannot read property 'map' of undefined",
  description:
    "Stack trace:\n  at UserList.render (src/components/UserList.tsx:42)\n  at processChild (node_modules/react-dom/...)",
  url: "https://linear.app/team/ENG-123",
  labels: ["bug", "production"],
  assignee: "Alice",
  comments: [
    { author: "user", body: "Happens on every page load", createdAt: "2026-03-15T10:00:00Z" },
  ],
});

describe("buildPrompt", () => {
  it("includes ticket title and id", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain(ticket.title);
    expect(prompt).toContain(ticket.id);
  });

  it("includes the ticket description and stack trace", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain("UserList.render");
    expect(prompt).toContain("src/components/UserList.tsx:42");
  });

  it("includes the ticket url", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain(ticket.url);
  });

  it("includes labels, priority, and assignee", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain("bug, production");
    expect(prompt).toContain("High");
    expect(prompt).toContain("Alice");
  });

  it("includes comments", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain("Happens on every page load");
  });

  it("instructs no refactoring, no features, no tests", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain("Do NOT refactor");
    expect(prompt).toContain("or write tests");
  });

  it("requests structured JSON output", () => {
    const prompt = buildPrompt(ticket);
    expect(prompt).toContain('"diagnosis"');
    expect(prompt).toContain('"confidence"');
    expect(prompt).toContain('"changedFiles"');
  });

  it("handles ticket with empty description and no comments", () => {
    const empty = makeTicket({ description: "" });
    const prompt = buildPrompt(empty);
    expect(prompt).toContain(empty.title);
    expect(prompt).not.toContain("Comments:");
  });
});

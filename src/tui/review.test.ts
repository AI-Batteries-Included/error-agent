import { describe, it, expect } from "vitest";
import { cycleAction, columnWidths } from "./review.js";
import type { ClassifiedTicket, Ticket } from "../types.js";

describe("cycleAction", () => {
  const actions = ["fix", "duplicate", "infra", "notabug"];

  it("advances to next action", () => {
    expect(cycleAction("fix", actions)).toBe("duplicate");
    expect(cycleAction("duplicate", actions)).toBe("infra");
  });

  it("wraps around to first action", () => {
    expect(cycleAction("notabug", actions)).toBe("fix");
  });

  it("falls back to first when current not found", () => {
    expect(cycleAction("unknown", actions)).toBe("fix");
  });
});

describe("columnWidths", () => {
  const ticket = (id: string, title: string): Ticket => ({
    id,
    title,
    description: "",
    url: "",
    labels: [],
    priority: "high",
    state: "open",
    createdAt: "",
    comments: [],
  });

  it("computes widths from data", () => {
    const items: ClassifiedTicket[] = [
      { ticketId: "T-1", action: "fix", reason: "" },
      { ticketId: "T-200", action: "duplicate", reason: "" },
    ];
    const ticketMap = new Map([
      ["T-1", ticket("T-1", "Short")],
      ["T-200", ticket("T-200", "A longer title here")],
    ]);
    const actions = ["fix", "duplicate"];
    const cols = columnWidths(items, ticketMap, actions);

    expect(cols.id).toBe(5); // "T-200".length
    expect(cols.title).toBe(19); // "A longer title here".length
    expect(cols.action).toBe(9); // "duplicate".length
  });

  it("caps title width at 40", () => {
    const longTitle = "x".repeat(60);
    const items: ClassifiedTicket[] = [
      { ticketId: "T-1", action: "fix", reason: "" },
    ];
    const ticketMap = new Map([["T-1", ticket("T-1", longTitle)]]);
    const cols = columnWidths(items, ticketMap, ["fix"]);

    expect(cols.title).toBe(40);
  });
});

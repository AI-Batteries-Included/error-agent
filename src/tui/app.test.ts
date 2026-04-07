import { describe, it, expect } from "vitest";
import { partition, initFixStatuses, updateStatus } from "./app.js";
import { buildComment } from "../agent.js";
import type { ClassifiedTicket, ClassificationRule, Ticket, TicketFixStatus } from "../types.js";

const ticket = (id: string, title = `Title ${id}`): Ticket => ({
  id,
  title,
  description: "",
  url: `https://linear.app/${id}`,
  labels: [],
  priority: "high",
  state: "open",
  createdAt: "2026-01-01T00:00:00Z",
  comments: [],
});

describe("partition", () => {
  it("splits items by predicate", () => {
    const [evens, odds] = partition([1, 2, 3, 4, 5], (n) => n % 2 === 0);
    expect(evens).toEqual([2, 4]);
    expect(odds).toEqual([1, 3, 5]);
  });

  it("returns two empty arrays for empty input", () => {
    const [a, b] = partition([], () => true);
    expect(a).toEqual([]);
    expect(b).toEqual([]);
  });

  it("puts everything in first array when all match", () => {
    const [yes, no] = partition(["a", "b"], () => true);
    expect(yes).toEqual(["a", "b"]);
    expect(no).toEqual([]);
  });
});

describe("buildComment", () => {
  const rule: ClassificationRule = {
    description: "Duplicate ticket",
    comment: "Closing as duplicate.\n\n**Reason:** {{reason}}",
    label: "duplicate",
    close: true,
  };

  it("substitutes {{reason}} and {{ticketId}}", () => {
    const ct: ClassifiedTicket = {
      ticketId: "T-1",
      action: "duplicate",
      reason: "Same as T-2",
    };
    const result = buildComment(rule.comment, ct, new Map());
    expect(result).toContain("Same as T-2");
    expect(result).not.toContain("{{reason}}");
  });

  it("substitutes {{duplicateOf}} with canonical ticket reference", () => {
    const ruleWithDupe: ClassificationRule = {
      description: "dup",
      comment: "Closing as duplicate.\n\nDuplicate of {{duplicateOf}}\n\n**Reason:** {{reason}}",
      label: "duplicate",
      close: true,
    };
    const ct: ClassifiedTicket = {
      ticketId: "T-1",
      action: "duplicate",
      duplicateOf: "T-2",
      reason: "identical",
    };
    const ticketMap = new Map([["T-2", ticket("T-2")]]);
    const result = buildComment(ruleWithDupe.comment, ct, ticketMap);
    expect(result).toContain("T-2 (https://linear.app/T-2)");
    expect(result).toContain("Closing as duplicate of T-2");
  });

  it("uses raw duplicateOf when canonical ticket not in map", () => {
    const ruleWithDupe: ClassificationRule = {
      description: "dup",
      comment: "Closing as duplicate.\n\nDuplicate of {{duplicateOf}}\n\n**Reason:** {{reason}}",
      label: "duplicate",
      close: true,
    };
    const ct: ClassifiedTicket = {
      ticketId: "T-1",
      action: "duplicate",
      duplicateOf: "T-99",
      reason: "identical",
    };
    const result = buildComment(ruleWithDupe.comment, ct, new Map());
    expect(result).toContain("T-99");
    expect(result).toContain("Closing as duplicate of T-99");
  });
});

describe("initFixStatuses", () => {
  it("creates pending statuses from classified tickets", () => {
    const ticketMap = new Map([
      ["T-1", ticket("T-1", "First bug")],
      ["T-2", ticket("T-2", "Second bug")],
    ]);
    const toFix: ClassifiedTicket[] = [
      { ticketId: "T-1", action: "fix", reason: "fixable" },
      { ticketId: "T-2", action: "fix", reason: "fixable" },
    ];
    const statuses = initFixStatuses(toFix, ticketMap);
    expect(statuses).toEqual([
      { ticketId: "T-1", title: "First bug", status: "pending" },
      { ticketId: "T-2", title: "Second bug", status: "pending" },
    ]);
  });

  it("falls back to empty title for missing tickets", () => {
    const toFix: ClassifiedTicket[] = [
      { ticketId: "T-99", action: "fix", reason: "fixable" },
    ];
    const statuses = initFixStatuses(toFix, new Map());
    expect(statuses[0].title).toBe("");
  });
});

describe("updateStatus", () => {
  const statuses: TicketFixStatus[] = [
    { ticketId: "T-1", title: "a", status: "pending" },
    { ticketId: "T-2", title: "b", status: "running" },
  ];

  it("updates matching ticket", () => {
    const result = updateStatus(statuses, "T-2", { status: "success", prUrl: "https://pr" });
    expect(result[1]).toEqual({
      ticketId: "T-2",
      title: "b",
      status: "success",
      prUrl: "https://pr",
    });
  });

  it("leaves non-matching tickets unchanged", () => {
    const result = updateStatus(statuses, "T-2", { status: "failed" });
    expect(result[0]).toBe(statuses[0]);
  });

  it("returns new array (immutable)", () => {
    const result = updateStatus(statuses, "T-1", { status: "running" });
    expect(result).not.toBe(statuses);
  });
});

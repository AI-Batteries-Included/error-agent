import { describe, it, expect } from "vitest";
import { parseLogLines, formatTime, formatContext } from "./log-panel.js";

describe("parseLogLines", () => {
  it("parses valid JSON log lines", () => {
    const input = '{"ts":"2026-01-01T12:00:00Z","level":"info","msg":"hello"}\n';
    const entries = parseLogLines(input);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      ts: "2026-01-01T12:00:00Z",
      level: "info",
      msg: "hello",
    });
  });

  it("parses multiple lines", () => {
    const input = [
      '{"ts":"2026-01-01T12:00:00Z","level":"info","msg":"one"}',
      '{"ts":"2026-01-01T12:00:01Z","level":"error","msg":"two"}',
    ].join("\n");
    expect(parseLogLines(input)).toHaveLength(2);
  });

  it("skips non-JSON lines", () => {
    const input = "plain text\n" +
      '{"ts":"2026-01-01T12:00:00Z","level":"info","msg":"ok"}\n' +
      "more text\n";
    const entries = parseLogLines(input);
    expect(entries).toHaveLength(1);
    expect(entries[0].msg).toBe("ok");
  });

  it("skips JSON without required log fields", () => {
    const input = '{"foo":"bar"}\n';
    expect(parseLogLines(input)).toHaveLength(0);
  });

  it("returns empty array for empty string", () => {
    expect(parseLogLines("")).toEqual([]);
  });

  it("preserves extra context fields", () => {
    const input = '{"ts":"t","level":"info","msg":"m","ticketId":"T-1","count":5}\n';
    const entries = parseLogLines(input);
    expect(entries[0]).toMatchObject({ ticketId: "T-1", count: 5 });
  });
});

describe("formatTime", () => {
  it("extracts HH:MM:SS from ISO timestamp", () => {
    expect(formatTime("2026-01-01T14:30:45.123Z")).toBe("14:30:45");
  });

  it("returns empty string for malformed timestamp", () => {
    expect(formatTime("not-a-date")).toBe("");
  });
});

describe("formatContext", () => {
  it("formats extra fields as key=value pairs", () => {
    const entry = { ts: "t", level: "info", msg: "m", ticketId: "T-1", count: 5 };
    const result = formatContext(entry);
    expect(result).toContain("ticketId=T-1");
    expect(result).toContain("count=5");
  });

  it("excludes ts, level, msg", () => {
    const entry = { ts: "t", level: "info", msg: "m" };
    expect(formatContext(entry)).toBe("");
  });

  it("JSON-stringifies non-string values", () => {
    const entry = { ts: "t", level: "info", msg: "m", data: { nested: true } };
    const result = formatContext(entry);
    expect(result).toContain('data={"nested":true}');
  });
});

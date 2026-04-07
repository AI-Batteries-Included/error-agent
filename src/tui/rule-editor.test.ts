import { describe, it, expect } from "vitest";
import {
  toEntries,
  toRecord,
  getFieldValue,
  setFieldValue,
} from "./rule-editor.js";
import type { RuleEntry, Field } from "./rule-editor.js";
import type { ClassificationRule } from "../types.js";

const rule = (desc: string, label?: string): ClassificationRule => ({
  description: desc,
  comment: "{{reason}}",
  label,
});

const entry = (name: string, desc: string, label?: string): RuleEntry => ({
  name,
  rule: rule(desc, label),
});

describe("toEntries / toRecord roundtrip", () => {
  it("converts rules to entries and back", () => {
    const rules: Record<string, ClassificationRule> = {
      duplicate: rule("dup", "duplicate"),
      infra: rule("infra issue", "infra"),
    };
    const entries = toEntries(rules);
    expect(entries).toHaveLength(2);
    expect(entries[0].name).toBe("duplicate");
    expect(entries[1].name).toBe("infra");

    const back = toRecord(entries);
    expect(back).toEqual(rules);
  });

  it("handles empty rules", () => {
    expect(toEntries({})).toEqual([]);
    expect(toRecord([])).toEqual({});
  });
});

describe("getFieldValue", () => {
  const e = entry("myRule", "a description", "my-label");
  e.rule.comment = "some comment";

  it("returns name", () => {
    expect(getFieldValue(e, "name")).toBe("myRule");
  });

  it("returns description", () => {
    expect(getFieldValue(e, "description")).toBe("a description");
  });

  it("returns comment", () => {
    expect(getFieldValue(e, "comment")).toBe("some comment");
  });

  it("returns label", () => {
    expect(getFieldValue(e, "label")).toBe("my-label");
  });

  it("returns empty string when label is undefined", () => {
    const noLabel = entry("x", "d");
    expect(getFieldValue(noLabel, "label")).toBe("");
  });
});

describe("setFieldValue", () => {
  const e = entry("original", "desc", "lbl");

  it("sets name without mutating original", () => {
    const updated = setFieldValue(e, "name", "renamed");
    expect(updated.name).toBe("renamed");
    expect(e.name).toBe("original");
  });

  it("sets description", () => {
    const updated = setFieldValue(e, "description", "new desc");
    expect(updated.rule.description).toBe("new desc");
  });

  it("sets comment", () => {
    const updated = setFieldValue(e, "comment", "new comment");
    expect(updated.rule.comment).toBe("new comment");
  });

  it("sets label", () => {
    const updated = setFieldValue(e, "label", "new-label");
    expect(updated.rule.label).toBe("new-label");
  });

  it("clears label to undefined when value is empty", () => {
    const updated = setFieldValue(e, "label", "");
    expect(updated.rule.label).toBeUndefined();
  });
});

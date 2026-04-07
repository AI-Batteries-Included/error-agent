import React, { useState } from "react";
import { Box, Text, useInput } from "ink";
import TextInput from "ink-text-input";
import type { ClassificationRule } from "../types.js";

export type RuleEntry = {
  name: string;
  rule: ClassificationRule;
};

type Props = {
  rules: Record<string, ClassificationRule>;
  onDone: (rules: Record<string, ClassificationRule>) => void;
  onQuit: () => void;
};

type Mode = "list" | "edit" | "add";
export type Field = "name" | "description" | "comment" | "label";

const FIELDS: Field[] = ["name", "description", "comment", "label"];

type EditState = {
  idx: number;
  field: Field;
  value: string;
};

// --- Pure helpers ---

export const toEntries = (rules: Record<string, ClassificationRule>): RuleEntry[] =>
  Object.entries(rules).map(([name, rule]) => ({ name, rule }));

export const toRecord = (entries: RuleEntry[]): Record<string, ClassificationRule> =>
  Object.fromEntries(entries.map((e) => [e.name, e.rule]));

export const getFieldValue = (entry: RuleEntry, field: Field): string => {
  switch (field) {
    case "name":
      return entry.name;
    case "description":
      return entry.rule.description;
    case "comment":
      return entry.rule.comment;
    case "label":
      return entry.rule.label ?? "";
  }
};

export const setFieldValue = (entry: RuleEntry, field: Field, value: string): RuleEntry => {
  switch (field) {
    case "name":
      return { ...entry, name: value };
    case "description":
      return { ...entry, rule: { ...entry.rule, description: value } };
    case "comment":
      return { ...entry, rule: { ...entry.rule, comment: value } };
    case "label":
      return { ...entry, rule: { ...entry.rule, label: value || undefined } };
  }
};

const toggleClose = (entry: RuleEntry): RuleEntry => ({
  ...entry,
  rule: { ...entry.rule, close: !entry.rule.close },
});

const nextField = (current: Field): Field | undefined => {
  const idx = FIELDS.indexOf(current);
  return idx < FIELDS.length - 1 ? FIELDS[idx + 1] : undefined;
};

const newRuleEntry = (name: string): RuleEntry => ({
  name: name.trim(),
  rule: {
    description: "",
    comment: "{{reason}}",
    label: name.trim(),
  },
});

// --- Subcomponents ---

const AddMode = ({
  name,
  onChangeName,
  onSubmit,
}: {
  name: string;
  onChangeName: (v: string) => void;
  onSubmit: (v: string) => void;
}) => (
  <Box flexDirection="column">
    <Text bold>Add Classification Rule</Text>
    <Text> </Text>
    <Box>
      <Text>Name: </Text>
      <TextInput value={name} onChange={onChangeName} onSubmit={onSubmit} />
    </Box>
    <Text> </Text>
    <Text dimColor>Enter a name for the new rule, or empty to cancel</Text>
  </Box>
);

const EditMode = ({
  entry,
  editState,
  onChangeValue,
  onSubmit,
}: {
  entry: RuleEntry;
  editState: EditState;
  onChangeValue: (v: string) => void;
  onSubmit: (v: string) => void;
}) => (
  <Box flexDirection="column">
    <Text bold>Editing: {entry.name}</Text>
    <Text> </Text>

    {FIELDS.map((f) => {
      if (f === editState.field) {
        return (
          <Box key={f}>
            <Text color="cyan">{f}: </Text>
            <TextInput
              value={editState.value}
              onChange={onChangeValue}
              onSubmit={onSubmit}
            />
          </Box>
        );
      }

      const val = getFieldValue(entry, f);
      return (
        <Box key={f}>
          <Text dimColor>{f}: </Text>
          <Text>{val.slice(0, 60)}{val.length > 60 ? "..." : ""}</Text>
        </Box>
      );
    })}

    <Text> </Text>
    <Text dimColor>close: {entry.rule.close ? "yes" : "no"} (toggle with [c] in list view)</Text>
    <Text> </Text>
    <Text dimColor>[Enter] to save field and advance</Text>
  </Box>
);

const ListMode = ({
  entries,
  cursor,
}: {
  entries: RuleEntry[];
  cursor: number;
}) => (
  <Box flexDirection="column" padding={1}>
    <Text bold>Classification Rules</Text>
    <Text dimColor>
      {entries.length} rules configured. "fix" is always available.
    </Text>
    <Text> </Text>

    <Box>
      <Text dimColor>
        {"  "}
        {"Name".padEnd(16)}
        {"Label".padEnd(12)}
        {"Close".padEnd(8)}
        {"Description"}
      </Text>
    </Box>

    {entries.length === 0 && (
      <Text dimColor>  No rules configured. Press [a] to add one.</Text>
    )}

    {entries.map((entry, i) => {
      const isCursor = i === cursor;
      return (
        <Box key={`${entry.name}-${i}`}>
          <Text inverse={isCursor}>
            {isCursor ? ">" : " "}{" "}
            {entry.name.padEnd(16)}
            {(entry.rule.label ?? "-").padEnd(12)}
            {(entry.rule.close ? "yes" : "no").padEnd(8)}
            {entry.rule.description.slice(0, 45)}
            {entry.rule.description.length > 45 ? "..." : ""}
          </Text>
        </Box>
      );
    })}

    <Text> </Text>
    <Box flexDirection="column">
      <Text dimColor>
        [Space] Proceed to classify{" "}
        [Enter] Edit rule{" "}
        [a] Add{" "}
        [d] Delete
      </Text>
      <Text dimColor>
        [c] Toggle close{" "}
        [j/k] Navigate{" "}
        [q] Quit
      </Text>
    </Box>
  </Box>
);

// --- Main component ---

export const RuleEditor = ({ rules: initialRules, onDone, onQuit }: Props) => {
  const [entries, setEntries] = useState<RuleEntry[]>(() => toEntries(initialRules));
  const [cursor, setCursor] = useState(0);
  const [mode, setMode] = useState<Mode>("list");
  const [editState, setEditState] = useState<EditState>({ idx: 0, field: "description", value: "" });
  const [addName, setAddName] = useState("");

  // List mode keybindings
  useInput(
    (input, key) => {
      if (mode !== "list") return;

      if (input === "q") {
        onQuit();
        return;
      }

      if (key.upArrow || input === "k") {
        setCursor((c) => Math.max(0, c - 1));
      }

      if (key.downArrow || input === "j") {
        setCursor((c) => Math.min(entries.length - 1, c + 1));
      }

      if (key.return && entries.length > 0) {
        const entry = entries[cursor];
        setEditState({ idx: cursor, field: "description", value: entry.rule.description });
        setMode("edit");
      }

      if (input === "a") {
        setAddName("");
        setMode("add");
      }

      if (input === "d" && entries.length > 0) {
        setEntries((prev) => prev.filter((_, i) => i !== cursor));
        setCursor((c) => Math.min(c, entries.length - 2));
      }

      if (input === "c" && entries[cursor]) {
        setEntries((prev) =>
          prev.map((e, i) => (i === cursor ? toggleClose(e) : e)),
        );
      }

      if (input === " ") {
        onDone(toRecord(entries));
      }
    },
    { isActive: mode === "list" },
  );

  const handleEditSubmit = (value: string) => {
    setEntries((prev) =>
      prev.map((e, i) =>
        i === editState.idx ? setFieldValue(e, editState.field, value) : e,
      ),
    );

    const next = nextField(editState.field);
    if (next) {
      const entry = entries[editState.idx];
      setEditState({ idx: editState.idx, field: next, value: getFieldValue(entry, next) });
    } else {
      setMode("list");
    }
  };

  const handleAddSubmit = (name: string) => {
    if (!name.trim()) {
      setMode("list");
      return;
    }
    const entry = newRuleEntry(name);
    setEntries((prev) => [...prev, entry]);
    const newIdx = entries.length;
    setCursor(newIdx);
    setEditState({ idx: newIdx, field: "description", value: "" });
    setMode("edit");
  };

  if (mode === "add") {
    return (
      <AddMode
        name={addName}
        onChangeName={setAddName}
        onSubmit={handleAddSubmit}
      />
    );
  }

  if (mode === "edit") {
    const entry = entries[editState.idx];
    if (!entry) return null;
    return (
      <EditMode
        entry={entry}
        editState={editState}
        onChangeValue={(v) => setEditState((s) => ({ ...s, value: v }))}
        onSubmit={handleEditSubmit}
      />
    );
  }

  return <ListMode entries={entries} cursor={cursor} />;
};

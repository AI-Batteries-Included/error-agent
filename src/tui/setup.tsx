import React, { useState } from "react";
import { Box, Text } from "ink";
import TextInput from "ink-text-input";

type SetupField = {
  key: string;
  label: string;
  required: boolean;
};

const FIELDS: SetupField[] = [
  { key: "LINEAR_API_KEY", label: "Linear API Key", required: true },
  { key: "LINEAR_TEAM_ID", label: "Linear Team ID", required: true },
  { key: "LINEAR_PROJECT_ID", label: "Linear Project ID", required: false },
  { key: "LINEAR_LABEL_ID", label: "Linear Label ID", required: false },
  { key: "GITHUB_OWNER", label: "GitHub Owner", required: true },
  { key: "GITHUB_REPO", label: "GitHub Repo", required: true },
  { key: "GITHUB_TOKEN", label: "GitHub Token", required: true },
];

type Props = {
  env: Record<string, string | undefined>;
  onDone: (values: Record<string, string>) => void;
};

export const Setup = ({ env, onDone }: Props) => {
  // Find fields that need input (missing from env)
  const fieldsToCollect = FIELDS.filter((f) => !env[f.key]);

  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of FIELDS) {
      initial[f.key] = env[f.key] ?? "";
    }
    return initial;
  });
  const [fieldIdx, setFieldIdx] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [error, setError] = useState<string>();

  // If nothing to collect, we'd never render — but handle edge case
  if (fieldsToCollect.length === 0) {
    // All fields present, just call onDone on first render
    // Use a ref to avoid calling in render — handled via effect in app
    return null;
  }

  const currentField = fieldsToCollect[fieldIdx];
  if (!currentField) {
    return null;
  }

  const handleSubmit = (value: string) => {
    const trimmed = value.trim();

    // Required fields cannot be empty
    if (currentField.required && !trimmed) {
      setError("This field is required");
      return;
    }

    setError(undefined);
    const updated = { ...values, [currentField.key]: trimmed };
    setValues(updated);
    setInputValue("");

    // Move to next field or finish
    if (fieldIdx < fieldsToCollect.length - 1) {
      setFieldIdx(fieldIdx + 1);
    } else {
      onDone(updated);
    }
  };

  return (
    <Box flexDirection="column">
      <Text bold>Setup</Text>
      <Text dimColor>Configure error-agent credentials</Text>
      <Text> </Text>

      {/* Show completed fields */}
      {fieldsToCollect.slice(0, fieldIdx).map((f) => (
        <Box key={f.key}>
          <Text dimColor>{f.label}: </Text>
          <Text>{f.key === "GITHUB_TOKEN" || f.key === "LINEAR_API_KEY" ? "****" : values[f.key]}</Text>
        </Box>
      ))}

      {/* Current field */}
      <Box>
        <Text color="cyan">
          {currentField.label}
          {currentField.required ? (
            <Text color="red"> (required)</Text>
          ) : (
            <Text dimColor> (optional)</Text>
          )}
          :{" "}
        </Text>
        <TextInput
          value={inputValue}
          onChange={(val) => {
            setInputValue(val);
            setError(undefined);
          }}
          onSubmit={handleSubmit}
        />
      </Box>

      {error && (
        <Text color="red">{error}</Text>
      )}

      {/* Show remaining fields */}
      <Text> </Text>
      {fieldsToCollect.slice(fieldIdx + 1).map((f) => (
        <Box key={f.key}>
          <Text dimColor>
            {f.label}
            {f.required ? " (required)" : " (optional)"}
          </Text>
        </Box>
      ))}

      <Text> </Text>
      <Text dimColor>
        {fieldIdx + 1}/{fieldsToCollect.length} fields
        {" | "}Press Enter to {currentField.required ? "submit" : "skip"}
      </Text>
    </Box>
  );
};

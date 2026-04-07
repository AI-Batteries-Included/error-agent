import React, { useState, useEffect } from "react";
import { Box, Text } from "ink";

type LogEntry = {
  ts: string;
  level: string;
  msg: string;
  [key: string]: unknown;
};

const MAX_LINES = 12;

const CONTEXT_KEYS = new Set(["ts", "level", "msg"]);

// --- Pure helpers ---

const levelColor = (level: string): string => {
  switch (level) {
    case "error":
      return "red";
    case "warn":
      return "yellow";
    case "info":
      return "green";
    case "debug":
      return "gray";
    default:
      return "white";
  }
};

export const formatTime = (ts: string): string =>
  ts.split("T")[1]?.slice(0, 8) ?? "";

export const formatContext = (entry: LogEntry): string =>
  Object.entries(entry)
    .filter(([k]) => !CONTEXT_KEYS.has(k))
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(" ");

const isJsonLogLine = (obj: unknown): obj is LogEntry =>
  typeof obj === "object" &&
  obj !== null &&
  "ts" in obj &&
  "level" in obj &&
  "msg" in obj;

export const parseLogLines = (str: string): LogEntry[] => {
  const entries: LogEntry[] = [];
  for (const line of str.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (isJsonLogLine(parsed)) {
        entries.push(parsed);
      }
    } catch {
      // Not a JSON log line
    }
  }
  return entries;
};

// --- Hook ---

export const useLogCapture = () => {
  const [logs, setLogs] = useState<LogEntry[]>([]);

  useEffect(() => {
    const origWrite = process.stdout.write.bind(process.stdout);

    process.stdout.write = ((
      chunk: string | Uint8Array,
      ...args: unknown[]
    ): boolean => {
      const str = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString();
      const parsed = parseLogLines(str);

      if (parsed.length > 0) {
        setLogs((prev) => [...prev.slice(-(MAX_LINES * 2)), ...parsed]);
        return true;
      }

      return origWrite(chunk, ...(args as []));
    }) as typeof process.stdout.write;

    return () => {
      process.stdout.write = origWrite;
    };
  }, []);

  return logs;
};

// --- Component ---

type Props = {
  logs: LogEntry[];
};

export const LogPanel = ({ logs }: Props) => {
  const visible = logs.slice(-MAX_LINES);

  return (
    <Box
      flexDirection="column"
      borderStyle="single"
      borderColor="gray"
      paddingX={1}
      height={MAX_LINES + 2}
    >
      <Text bold dimColor>Logs</Text>
      {visible.length === 0 && <Text dimColor>Waiting for activity...</Text>}
      {visible.map((entry, i) => {
        const ctx = formatContext(entry);
        return (
          <Text key={i} wrap="truncate">
            <Text dimColor>{formatTime(entry.ts)}</Text>{" "}
            <Text color={levelColor(entry.level)}>{entry.level.padEnd(5)}</Text>{" "}
            <Text>{entry.msg}</Text>
            {ctx && <Text dimColor> {ctx.slice(0, 60)}</Text>}
          </Text>
        );
      })}
    </Box>
  );
};

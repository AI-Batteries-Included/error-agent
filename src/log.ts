type LogLevel = "debug" | "info" | "warn" | "error";

type LogEntry = {
  level: LogLevel;
  msg: string;
  [key: string]: unknown;
};

const write = (entry: LogEntry) => {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
  if (entry.level === "error") {
    process.stderr.write(line + "\n");
  } else {
    process.stdout.write(line + "\n");
  }
};

export const log = {
  debug: (msg: string, ctx?: Record<string, unknown>) =>
    write({ level: "debug", msg, ...ctx }),
  info: (msg: string, ctx?: Record<string, unknown>) =>
    write({ level: "info", msg, ...ctx }),
  warn: (msg: string, ctx?: Record<string, unknown>) =>
    write({ level: "warn", msg, ...ctx }),
  error: (msg: string, ctx?: Record<string, unknown>) =>
    write({ level: "error", msg, ...ctx }),
};

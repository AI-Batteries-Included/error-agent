import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";
import { Writable, Readable } from "node:stream";

const state = {
  stdout: "",
  exitCode: 0,
  stdinData: "",
  spawnArgs: null as { cmd: string; args: string[]; opts: unknown } | null,
};

vi.mock("node:child_process", () => ({
  spawn: (cmd: string, args: string[], opts: unknown) => {
    state.spawnArgs = { cmd, args, opts };
    state.stdinData = "";
    const child = new EventEmitter();

    const stdin = new Writable({
      write(chunk, _enc, cb) {
        state.stdinData += chunk.toString();
        cb();
      },
    });

    const stdout = new Readable({ read() {} });
    const stderr = new Readable({ read() {} });

    Object.assign(child, { stdin, stdout, stderr, kill: vi.fn() });

    // Delay emit until after stdin is written
    const origEnd = stdin.end.bind(stdin) as Writable["end"];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    stdin.end = ((...args: any[]) => {
      origEnd(...(args as []));
      process.nextTick(() => {
        stdout.push(state.stdout);
        stdout.push(null);
        stderr.push(null);
        child.emit("close", state.exitCode);
      });
      return stdin;
    }) as typeof stdin.end;

    return child;
  },
}));

import { runClaude } from "./claude.js";

const validOutput = `
I found the bug and fixed it.

\`\`\`json
{
  "diagnosis": "Null check was missing on user.addresses",
  "confidence": "high",
  "changedFiles": ["src/user.ts"]
}
\`\`\`
`;

beforeEach(() => {
  state.stdout = "";
  state.exitCode = 0;
  state.stdinData = "";
  state.spawnArgs = null;
});

describe("runClaude", () => {
  it("passes correct flags and pipes prompt via stdin", async () => {
    state.stdout = validOutput;

    await runClaude("fix this", "/tmp/work");

    expect(state.spawnArgs!.cmd).toBe("claude");
    expect(state.spawnArgs!.args).toEqual([
      "-p",
      "-",
      "--dangerously-skip-permissions",
      "--output-format",
      "text",
    ]);
    expect(state.spawnArgs!.opts).toEqual(
      expect.objectContaining({ cwd: "/tmp/work" }),
    );
    expect(state.stdinData).toBe("fix this");
  });

  it("passes --max-turns when provided", async () => {
    state.stdout = validOutput;

    await runClaude("fix this", "/tmp/work", 5);

    expect(state.spawnArgs!.args).toContain("--max-turns");
    expect(state.spawnArgs!.args).toContain("5");
  });

  it("parses valid JSON output from Claude", async () => {
    state.stdout = validOutput;

    const result = await runClaude("fix this", "/tmp/work");

    expect(result.diagnosis).toBe("Null check was missing on user.addresses");
    expect(result.confidence).toBe("high");
    expect(result.changedFiles).toEqual(["src/user.ts"]);
    expect(result.raw).toBe(validOutput);
  });

  it("throws on missing JSON block", async () => {
    state.stdout = "I tried but couldn't fix it.";

    await expect(runClaude("fix this", "/tmp/work")).rejects.toThrow(
      "No JSON block found",
    );
  });

  it("throws on invalid confidence value", async () => {
    state.stdout = validOutput.replace('"high"', '"maybe"');

    await expect(runClaude("fix this", "/tmp/work")).rejects.toThrow();
  });

  it("throws on non-zero exit code", async () => {
    state.stdout = "";
    state.exitCode = 1;

    await expect(runClaude("fix this", "/tmp/work")).rejects.toThrow(
      "Claude exited with code 1",
    );
  });

  it("strips sensitive env vars from subprocess", async () => {
    process.env.GITHUB_TOKEN = "ghp_secret";
    process.env.LINEAR_API_KEY = "lin_secret";
    process.env.DATABASE_URL = "postgres://secret";

    state.stdout = validOutput;
    await runClaude("fix this", "/tmp/work");

    const opts = state.spawnArgs!.opts as { env: Record<string, string> };
    expect(opts.env.GITHUB_TOKEN).toBeUndefined();
    expect(opts.env.LINEAR_API_KEY).toBeUndefined();
    expect(opts.env.DATABASE_URL).toBeUndefined();
    expect(opts.env.PATH).toBe(process.env.PATH);
    expect(opts.env.HOME).toBe(process.env.HOME);

    delete process.env.GITHUB_TOKEN;
    delete process.env.LINEAR_API_KEY;
    delete process.env.DATABASE_URL;
  });
});

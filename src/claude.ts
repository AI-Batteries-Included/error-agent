import { spawn } from "node:child_process";
import { z } from "zod";
import { Confidence } from "./types.js";
import { log } from "./log.js";

export const extractJsonBlock = (text: string): unknown => {
  const match = text.match(/```json\s*([\s\S]*?)\s*```/);
  if (!match) throw new Error("No JSON block found in Claude output");
  return JSON.parse(match[1]);
};

const ENV_ALLOWLIST = new Set([
  // Node / system
  "HOME",
  "USER",
  "PATH",
  "SHELL",
  "TERM",
  "LANG",
  "NODE_ENV",
  "NODE_OPTIONS",
  "NODE_PATH",
  "NPM_CONFIG_PREFIX",
  // Claude CLI needs these
  "ANTHROPIC_API_KEY",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "AWS_REGION",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "AWS_PROFILE",
  // Git
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
  "GIT_SSH_COMMAND",
  "GIT_TERMINAL_PROMPT",
]);

const sanitizeEnv = (
  env: NodeJS.ProcessEnv,
): Record<string, string> => {
  const clean: Record<string, string> = {};
  for (const key of ENV_ALLOWLIST) {
    if (env[key] != null) clean[key] = env[key]!;
  }
  return clean;
};

type RunClaudeOpts = {
  maxTurns?: number;
  timeoutMs?: number;
};

const spawnClaude = (
  prompt: string,
  cwd: string,
  opts?: RunClaudeOpts,
): Promise<{ stdout: string; stderr: string }> =>
  new Promise((resolve, reject) => {
    const args = [
      "-p",
      "-",
      "--dangerously-skip-permissions",
      "--output-format",
      "text",
    ];
    if (opts?.maxTurns) args.push("--max-turns", String(opts.maxTurns));

    const env = sanitizeEnv(process.env);

    const child = spawn("claude", args, {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => errChunks.push(d));

    const timeout = opts?.timeoutMs ?? 10 * 60 * 1000;
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Claude subprocess timed out after ${timeout}ms`));
    }, timeout);

    child.on("close", (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(chunks).toString();
      const stderr = Buffer.concat(errChunks).toString();
      if (code !== 0) {
        reject(new Error(`Claude exited with code ${code}: ${stderr || stdout}`));
      } else {
        resolve({ stdout, stderr });
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.stdin.write(prompt);
    child.stdin.end();
  });

export const runClaudeJson = async <T>(
  prompt: string,
  cwd: string,
  schema: z.ZodType<T>,
  opts?: RunClaudeOpts,
): Promise<{ parsed: T; raw: string }> => {
  log.debug("spawning claude subprocess", {
    cwd,
    promptLength: prompt.length,
    maxTurns: opts?.maxTurns,
    timeoutMs: opts?.timeoutMs,
  });

  const startMs = Date.now();
  const { stdout } = await spawnClaude(prompt, cwd, opts);
  const durationMs = Date.now() - startMs;

  log.info("claude subprocess finished", {
    durationMs,
    outputLength: stdout.length,
  });

  const parsed = schema.parse(extractJsonBlock(stdout));
  return { parsed, raw: stdout };
};

const fixResultSchema = z.object({
  diagnosis: z.string(),
  confidence: z.nativeEnum(Confidence),
  changedFiles: z.array(z.string()),
});

export const runClaude = async (
  prompt: string,
  cwd: string,
  maxTurns?: number,
) => {
  const { parsed, raw } = await runClaudeJson(prompt, cwd, fixResultSchema, {
    maxTurns,
  });
  return { ticketId: "", ...parsed, raw };
};

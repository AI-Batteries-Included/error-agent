import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";

const execFile = promisify(execFileCb);

const git = (args: string[], cwd?: string) =>
  execFile("git", args, { cwd }).then(({ stdout }) => stdout.trim());

export const clone = (url: string, dest: string): Promise<string> =>
  git(["clone", "--depth", "1", url, dest]);

export const checkout = (dest: string, branch: string): Promise<string> =>
  git(["checkout", "-b", branch], dest);

export const commitAll = (dest: string, message: string): Promise<string> =>
  git(["add", "-A"], dest).then(() => git(["commit", "-m", message], dest));

export const push = (dest: string, branch: string): Promise<string> =>
  git(["push", "origin", branch], dest);

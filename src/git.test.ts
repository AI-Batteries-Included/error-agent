import { describe, it, expect, vi, beforeEach } from "vitest";
import { clone, checkout, commitAll, push } from "./git.js";

const mockExecFile = vi.fn().mockResolvedValue({ stdout: "", stderr: "" });

vi.mock("node:child_process", () => ({
  execFile: (
    cmd: string,
    args: string[],
    opts: unknown,
    cb: (err: Error | null, result: { stdout: string; stderr: string }) => void,
  ) => {
    mockExecFile(cmd, args, opts).then(
      (r: { stdout: string; stderr: string }) => cb(null, r),
      (e: Error) => cb(e, { stdout: "", stderr: "" }),
    );
  },
}));

beforeEach(() => mockExecFile.mockClear());

describe("git helpers", () => {
  it("clone runs git clone --depth 1", async () => {
    await clone("https://github.com/org/repo.git", "/tmp/dest");
    expect(mockExecFile).toHaveBeenCalledWith(
      "git",
      ["clone", "--depth", "1", "https://github.com/org/repo.git", "/tmp/dest"],
      expect.objectContaining({ cwd: undefined }),
    );
  });

  it("checkout creates a new branch", async () => {
    await checkout("/tmp/dest", "fix/ENG-123");
    expect(mockExecFile).toHaveBeenCalledWith(
      "git",
      ["checkout", "-b", "fix/ENG-123"],
      expect.objectContaining({ cwd: "/tmp/dest" }),
    );
  });

  it("commitAll stages all and commits", async () => {
    await commitAll("/tmp/dest", "fix: thing");
    expect(mockExecFile).toHaveBeenCalledTimes(2);
    expect(mockExecFile).toHaveBeenCalledWith(
      "git",
      ["add", "-A"],
      expect.objectContaining({ cwd: "/tmp/dest" }),
    );
    expect(mockExecFile).toHaveBeenCalledWith(
      "git",
      ["commit", "-m", "fix: thing"],
      expect.objectContaining({ cwd: "/tmp/dest" }),
    );
  });

  it("push pushes branch to origin", async () => {
    await push("/tmp/dest", "fix/ENG-123");
    expect(mockExecFile).toHaveBeenCalledWith(
      "git",
      ["push", "origin", "fix/ENG-123"],
      expect.objectContaining({ cwd: "/tmp/dest" }),
    );
  });
});

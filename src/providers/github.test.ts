import { describe, it, expect, vi } from "vitest";

vi.mock("../git.js", () => ({
  clone: vi.fn().mockResolvedValue(""),
  checkout: vi.fn().mockResolvedValue(""),
  commitAll: vi.fn().mockResolvedValue(""),
  push: vi.fn().mockResolvedValue(""),
}));

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(() => ({
    pulls: {
      create: vi.fn().mockResolvedValue({
        data: { html_url: "https://github.com/org/repo/pull/1" },
      }),
    },
  })),
}));

import * as git from "../git.js";
import { Octokit } from "@octokit/rest";
import { createGitHubProvider } from "./github.js";

const provider = createGitHubProvider({
  owner: "org",
  repo: "repo",
  token: "ghp_test",
});

describe("GitHubProvider", () => {
  it("clone delegates to git.clone with token URL", async () => {
    await provider.clone("/tmp/dest");
    expect(git.clone).toHaveBeenCalledWith(
      expect.stringContaining("ghp_test@github.com/org/repo.git"),
      "/tmp/dest",
    );
  });

  it("createBranch delegates to git.checkout", async () => {
    await provider.createBranch("/tmp/dest", "fix/thing");
    expect(git.checkout).toHaveBeenCalledWith("/tmp/dest", "fix/thing");
  });

  it("commitAndPush stages, commits, and pushes", async () => {
    await provider.commitAndPush("/tmp/dest", "fix: thing", "fix/thing");
    expect(git.commitAll).toHaveBeenCalledWith("/tmp/dest", "fix: thing");
    expect(git.push).toHaveBeenCalledWith("/tmp/dest", "fix/thing");
  });

  it("openPR creates PR via Octokit and returns URL", async () => {
    const url = await provider.openPR({
      title: "fix: thing",
      body: "Fixes the thing",
      branch: "fix/thing",
      base: "main",
    });

    expect(url).toBe("https://github.com/org/repo/pull/1");

    const instance = vi.mocked(Octokit).mock.results[0].value;
    expect(instance.pulls.create).toHaveBeenCalledWith({
      owner: "org",
      repo: "repo",
      title: "fix: thing",
      body: "Fixes the thing",
      head: "fix/thing",
      base: "main",
    });
  });
});

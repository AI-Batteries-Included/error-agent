import { Octokit } from "@octokit/rest";
import type { SourceControlProvider } from "../types.js";
import * as git from "../git.js";
import { log } from "../log.js";

type GitHubProviderOpts = {
  owner: string;
  repo: string;
  token: string;
};

export const createGitHubProvider = (
  opts: GitHubProviderOpts,
): SourceControlProvider => {
  const octokit = new Octokit({ auth: opts.token });
  const repoUrl = `https://x-access-token:${opts.token}@github.com/${opts.owner}/${opts.repo}.git`;

  return {
    clone: async (dest) => {
      log.info("git clone", { repo: `${opts.owner}/${opts.repo}`, dest });
      await git.clone(repoUrl, dest);
      log.debug("git clone complete", { dest });
    },

    createBranch: async (dest, branchName) => {
      log.debug("git checkout -b", { branchName, dest });
      await git.checkout(dest, branchName);
    },

    commitAndPush: async (dest, message, branch) => {
      log.info("git commit and push", { branch, message });
      await git.commitAll(dest, message);
      await git.push(dest, branch);
      log.info("git push complete", { branch });
    },

    openPR: async ({ title, body, branch, base }) => {
      log.info("creating github PR", {
        repo: `${opts.owner}/${opts.repo}`,
        branch,
        base,
        title,
      });
      const { data } = await octokit.pulls.create({
        owner: opts.owner,
        repo: opts.repo,
        title,
        body,
        head: branch,
        base,
      });
      log.info("github PR created", { prUrl: data.html_url, prNumber: data.number });
      return data.html_url;
    },
  };
};

import { fixAll, defaultRules } from "./agent.js";
import { createLinearProvider } from "./providers/linear.js";
import { createGitHubProvider } from "./providers/github.js";

const required = (name: string): string => {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
};

export const run = (opts?: { dryRun?: boolean }) =>
  fixAll({
    tickets: createLinearProvider({
      apiKey: required("LINEAR_API_KEY"),
      teamId: required("LINEAR_TEAM_ID"),
      projectId: process.env.LINEAR_PROJECT_ID,
      labelId: process.env.LINEAR_LABEL_ID,
    }),
    sourceControl: createGitHubProvider({
      owner: required("GITHUB_OWNER"),
      repo: required("GITHUB_REPO"),
      token: required("GITHUB_TOKEN"),
    }),
    repoUrl: `https://github.com/${required("GITHUB_OWNER")}/${required("GITHUB_REPO")}.git`,
    classificationRules: defaultRules,
    dryRun: opts?.dryRun,
  });

#!/usr/bin/env npx tsx
import "dotenv/config";
import React from "react";
import { render } from "ink";
import { App } from "../src/tui/app.js";
import { createLinearProvider } from "../src/providers/linear.js";
import { createGitHubProvider } from "../src/providers/github.js";
import { defaultRules } from "../src/agent.js";

const required = (name: string): string => {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
};

const dryRun = process.argv.includes("--dry-run");

const config = {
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
  dryRun,
};

process.stdout.write("\x1B[2J\x1B[H");
render(React.createElement(App, { config }));

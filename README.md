# error-agent

[![CI](https://github.com/AI-Batteries-Included/error-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-Batteries-Included/error-agent/actions/workflows/ci.yml)

Automated production error fixer. Fetches open error tickets from Linear, classifies them using Claude, fixes code bugs via `claude -p` subprocess, opens GitHub PRs, and comments on tickets.

Runs inside a Docker container with `--dangerously-skip-permissions` so Claude can make unattended code changes in an isolated environment.

## How it works

1. **Fetch** — Pulls open tickets from Linear (filtered by team, project, and/or label)
2. **Classify** — Sends all tickets to Claude in a single batch to triage them:
   - `fix` — actionable code bug, proceeds to the fix pipeline
   - `duplicate` — same root cause as another ticket, closes it
   - `infra` — infrastructure/environment issue, not fixable in code
   - `notabug` — not actionable (expected behavior, user error, already resolved)
3. **Fix** — For each `fix` ticket: clones the repo, creates a branch, runs `claude -p` to diagnose and fix, then commits and pushes
4. **Handle result** — If Claude is confident: opens a PR and comments on the ticket. Otherwise: comments "needs human review"

## Setup

```bash
cp .env.example .env
# Fill in your credentials
```

| Variable | Required | Description |
|---|---|---|
| `LINEAR_API_KEY` | Yes | Linear API key |
| `LINEAR_TEAM_ID` | Yes | Linear team ID to fetch tickets from |
| `LINEAR_PROJECT_ID` | No | Filter tickets to a specific project |
| `LINEAR_LABEL_ID` | No | Filter tickets to a specific label |
| `GITHUB_OWNER` | Yes | GitHub org or user |
| `GITHUB_REPO` | Yes | GitHub repo name |
| `GITHUB_TOKEN` | Yes | GitHub PAT with `repo` scope (needs PR create permission) |

## Running

### Local (dry run)

Classifies tickets without making any changes:

```bash
npm start -- --dry-run
```

### Local (real run)

```bash
npm start
```

### Docker

```bash
docker build -t error-agent .

docker run --rm \
  --env-file .env \
  -v ~/.claude:/home/node/.claude:ro \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid \
  --cap-drop=ALL \
  --security-opt=no-new-privileges \
  error-agent
```

Add `--dry-run` after the image name for a dry run.

#### Docker authentication

The container needs an `ANTHROPIC_API_KEY` to call Claude. Set it in your `.env` file (get one from [console.anthropic.com](https://console.anthropic.com)) — the `--env-file .env` flag passes it to the container.

For local development on macOS, `scripts/docker-run.sh` can extract a token from your macOS Keychain instead (`npm run docker:run`). This is a convenience shortcut, not recommended for production.

### launchd (macOS)

To run on a schedule via launchd, create a plist like:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.example.error-agent</string>
    <key>ProgramArguments</key>
    <array>
        <string>/opt/homebrew/bin/npx</string>
        <string>tsx</string>
        <string>bin/fix-errors.ts</string>
    </array>
    <key>WorkingDirectory</key>
    <string>/path/to/error-agent</string>
    <key>StartInterval</key>
    <integer>3600</integer>
    <key>StandardOutPath</key>
    <string>/tmp/error-agent.stdout.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/error-agent.stderr.log</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    </dict>
</dict>
</plist>
```

Save it as `~/Library/LaunchAgents/com.example.error-agent.plist`, then:

```bash
launchctl load ~/Library/LaunchAgents/com.example.error-agent.plist
```

## How Claude is invoked

error-agent shells out to `claude -p` (Claude Code's non-interactive mode) rather than using the Agent SDK or API directly. This is intentional:

- **Full tool access** — Claude Code gives the subprocess file editing, shell commands, and other tools out of the box. The Agent SDK would require reimplementing all of that.
- **Same behavior as a human** — The fix subprocess works exactly like a developer running `claude -p "fix this bug"` in a terminal. No custom tool definitions or prompt engineering for tool use.
- **`--dangerously-skip-permissions`** — Required for unattended operation. The Docker container provides the isolation boundary instead of Claude Code's permission system.

The subprocess receives only allowlisted environment variables (see [Security](#security)) — it cannot access `GITHUB_TOKEN`, `LINEAR_API_KEY`, or other credentials even if a prompt injection tries to exfiltrate them.

## Extending

### Providers

The architecture is pluggable. `TicketProvider` and `SourceControlProvider` are plain objects of functions — no classes, no inheritance.

To add a new ticket source (e.g. Jira, GitHub Issues), implement `TicketProvider`:

```typescript
import type { TicketProvider } from "error-agent";

const myProvider: TicketProvider = {
  fetchOpenTickets: async () => { /* ... */ },
  postComment: async (ticketId, comment) => { /* ... */ },
  addLabel: async (ticketId, label) => { /* ... */ },
  closeTicket: async (ticketId) => { /* ... */ },
};
```

To add a new git host (e.g. GitLab), implement `SourceControlProvider`:

```typescript
import type { SourceControlProvider } from "error-agent";

const myProvider: SourceControlProvider = {
  clone: async (dest) => { /* ... */ },
  createBranch: async (dest, branchName) => { /* ... */ },
  commitAndPush: async (dest, message, branch) => { /* ... */ },
  openPR: async ({ title, body, branch, base }) => { /* returns PR URL */ },
};
```

Then pass them to `fixAll`:

```typescript
import { fixAll } from "error-agent";

await fixAll({
  tickets: myProvider,
  sourceControl: myGitProvider,
  repoUrl: "https://...",
});
```

### Classification rules

Classification is fully data-driven. Each rule defines a category that Claude can assign to a ticket, along with the action to take. The `fix` action is always available — it sends the ticket to the fix pipeline. Everything else is defined by rules.

The default rules handle `duplicate`, `infra`, and `notabug`. Override or extend them via `classificationRules`:

```typescript
import { fixAll, defaultRules } from "error-agent";

await fixAll({
  // ...providers...
  classificationRules: {
    // Keep the defaults and add your own
    ...defaultRules,
    "flaky-test": {
      description: "A flaky test that passes on retry.",
      comment: "Marked as flaky test: {{reason}}",
      label: "flaky",
    },
    // Override a default
    duplicate: {
      ...defaultRules.duplicate,
      comment: "Dupe of {{duplicateOf}} — {{reason}}",
      label: "dupe",
    },
  },
});
```

Each rule has:
- `description` — injected into the classification prompt so Claude knows when to use it
- `comment` — template posted to the ticket. Supports `{{reason}}`, `{{ticketId}}`, `{{duplicateOf}}`
- `label` — (optional) label to add to the ticket
- `close` — (optional) whether to close the ticket

To remove a default category, pass your own rules without it:

```typescript
await fixAll({
  classificationRules: {
    duplicate: defaultRules.duplicate,
    // no infra, no notabug — Claude will only classify as fix or duplicate
  },
});
```

## Security

The Claude subprocess runs with `--dangerously-skip-permissions`, giving it full shell access inside the container. Several layers mitigate the risk of exfiltration or misuse:

**Environment sanitization** — The Claude subprocess only receives an allowlisted set of environment variables (PATH, HOME, ANTHROPIC_API_KEY, git config, etc.). Secrets like `GITHUB_TOKEN`, `LINEAR_API_KEY`, and any other app-level credentials are stripped from its environment. Even if a prompt injection tricks Claude into running `env` or `printenv`, the tokens aren't there.

**Container hardening** (Docker) —
- `--read-only` filesystem with a tmpfs `/tmp` for work directories
- `--cap-drop=ALL` removes all Linux capabilities
- `--security-opt=no-new-privileges` prevents privilege escalation
- Runs as non-root `node` user
- `~/.claude` mounted read-only

**Fargate equivalent** —
- `readonlyRootFilesystem: true` on the task definition
- Ephemeral storage for `/tmp`
- Private subnet with security group egress rules allowlisting only `api.anthropic.com`, `api.github.com`, `api.linear.app`
- Secrets injected via Secrets Manager (never as plain env vars)
- No SSH, no exec access to running tasks

**Network allowlisting** — Not enforced at the code level. For Docker, use a custom network with iptables rules. For Fargate, use VPC security group egress rules. The target allowlist: `api.anthropic.com`, `api.github.com`, `api.linear.app`, and the git clone host.

## Testing

```bash
npm run typecheck      # type check
npm test               # all tests
npm run test:unit      # unit tests only
npm run test:integration  # integration test
npm run test:e2e       # e2e (requires E2E=true + real credentials)
```

## Architecture

```
bin/fix-errors.ts      CLI entry point
src/cli.ts             Config wiring (env vars -> providers)
src/agent.ts           Pipeline orchestration (fixAll, fixOne, handleResult, handleClassification)
src/classify.ts        Ticket classification via Claude
src/prompt.ts          Fix prompt builder
src/claude.ts          Claude subprocess wrapper (spawn, stdin piping)
src/git.ts             Git CLI helpers
src/log.ts             Structured JSON logging
src/types.ts           All type definitions and enums
src/providers/
  linear.ts            Linear ticket provider
  github.ts            GitHub source control provider
```

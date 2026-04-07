# Contributing to error-agent

Thanks for your interest in contributing! This guide covers the basics.

## Getting started

```bash
git clone https://github.com/AI-Batteries-Included/error-agent.git
cd error-agent
npm install
```

## Development workflow

```bash
npm run typecheck      # type check
npm test               # all tests
npm run test:unit      # unit tests only
npm run test:integration  # integration test
```

Typecheck and tests must pass before submitting a PR.

## Project structure

- `src/` — core library code
- `src/providers/` — ticket and source control provider implementations
- `test/` — integration and e2e tests
- `bin/` — CLI entry point
- Unit tests live next to the files they test (e.g. `src/agent.test.ts`)

## Adding a ticket provider

Implement the `TicketProvider` interface in `src/providers/`. See `linear.ts` for reference. Include a test file alongside it.

## Adding a source control provider

Implement the `SourceControlProvider` interface in `src/providers/`. See `github.ts` for reference.

## Adding a classification rule

Classification rules are data, not code. Users define them in their config — no source changes needed. If you want to change the **defaults** that ship with error-agent, edit `defaultRules` in `src/agent.ts`.

## Code style

- Functional style — plain objects and functions, no classes
- Keep modules small and focused
- Structured JSON logging via `src/log.ts`
- Validate external data with zod

## Pull requests

- Create a branch from `main`
- Keep PRs focused — one feature or fix per PR
- Include tests for new behavior
- Run `npm run typecheck` and `npm test` before pushing

## Reporting issues

Open an issue on GitHub. Include steps to reproduce, expected behavior, and actual behavior.

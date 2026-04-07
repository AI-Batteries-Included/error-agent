#!/usr/bin/env npx tsx
import "dotenv/config";
import { log } from "../src/log.js";
import { run } from "../src/cli.js";

const dryRun = process.argv.includes("--dry-run");

log.info("error-agent starting", { dryRun });

run({ dryRun })
  .then((results) => {
    log.info("error-agent finished", {
      dryRun,
      ticketsProcessed: results.length,
      results: results.map((r) => ({
        ticketId: r.ticketId,
        confidence: r.confidence,
        changedFiles: r.changedFiles,
      })),
    });
    process.exit(0);
  })
  .catch((err) => {
    log.error("error-agent fatal error", {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    process.exit(1);
  });

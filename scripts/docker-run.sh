#!/usr/bin/env bash
set -euo pipefail

# Extract the OAuth access token from macOS Keychain at runtime
# and pass it to the Docker container as ANTHROPIC_API_KEY.
# This avoids mounting keychain-dependent files into Linux containers.

CREDS_JSON=$(security find-generic-password -s "Claude Code-credentials" -a "$(whoami)" -w 2>/dev/null)
if [ -z "$CREDS_JSON" ]; then
  echo "Error: Could not read Claude Code credentials from macOS Keychain" >&2
  exit 1
fi

ACCESS_TOKEN=$(echo "$CREDS_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['claudeAiOauth']['accessToken'])")
if [ -z "$ACCESS_TOKEN" ]; then
  echo "Error: Could not extract access token from credentials" >&2
  exit 1
fi

exec docker run --rm \
  --env-file .env \
  -e "ANTHROPIC_API_KEY=${ACCESS_TOKEN}" \
  error-agent

#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

cd "$APP_DIR"

if curl --silent --fail http://127.0.0.1:8081/status >/dev/null 2>&1; then
  echo "Metro is already running on http://localhost:8081. Reusing the existing server."
  exit 0
fi

if lsof -ti tcp:8081 >/dev/null 2>&1; then
  echo "Port 8081 is already in use by a non-responsive process. Stop that process first, then rerun pnpm rn:dev." >&2
  exit 1
fi

exec react-native start --config metro.config.js

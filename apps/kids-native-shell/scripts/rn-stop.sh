#!/usr/bin/env bash

set -euo pipefail

PIDS="$(lsof -ti tcp:8081 || true)"

if [ -z "$PIDS" ]; then
  echo "Nothing is listening on port 8081."
  exit 0
fi

echo "Stopping processes on port 8081: $PIDS"
echo "$PIDS" | xargs kill

sleep 1

REMAINING="$(lsof -ti tcp:8081 || true)"
if [ -n "$REMAINING" ]; then
  echo "Processes still running on port 8081, forcing stop: $REMAINING"
  echo "$REMAINING" | xargs kill -9
fi

echo "Port 8081 is now free."

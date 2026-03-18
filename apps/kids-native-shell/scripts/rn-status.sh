#!/usr/bin/env bash

set -euo pipefail

if curl --silent --fail http://127.0.0.1:8081/status >/dev/null 2>&1; then
  echo "Metro is running on http://localhost:8081"
  exit 0
fi

if lsof -ti tcp:8081 >/dev/null 2>&1; then
  echo "Port 8081 is in use, but it does not appear to be a healthy Metro server."
  exit 1
fi

echo "Metro is not running."

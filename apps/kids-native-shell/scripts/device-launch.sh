#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$APP_DIR/../.." && pwd)"

load_env_files() {
  set -a
  if [ -f "$REPO_ROOT/.env.local" ]; then
    . "$REPO_ROOT/.env.local"
  fi
  if [ -f "$REPO_ROOT/apps/native/.env.local" ]; then
    . "$REPO_ROOT/apps/native/.env.local"
  fi
  if [ -f "$APP_DIR/.env.local" ]; then
    . "$APP_DIR/.env.local"
  fi
  set +a
}

ensure_required_tool() {
  local tool_name="$1"
  if ! command -v "$tool_name" >/dev/null 2>&1; then
    echo "Missing required tool: $tool_name" >&2
    exit 1
  fi
}

pick_device_id() {
  if [ -n "${GROW_IOS_DEVICE_ID:-}" ]; then
    echo "$GROW_IOS_DEVICE_ID"
    return
  fi

  local requested_name="${GROW_IOS_DEVICE_NAME:-}"

  python3 - "$requested_name" <<'PY'
import json
import subprocess
import sys

requested_name = sys.argv[1]
raw = subprocess.check_output(["xcrun", "xcdevice", "list"], text=True)
devices = json.loads(raw)

physical = [
    device for device in devices
    if not device.get("simulator")
    and device.get("available") is True
    and device.get("platform") == "com.apple.platform.iphoneos"
]

if requested_name:
    for device in physical:
        if device.get("name") == requested_name:
            print(device["identifier"])
            sys.exit(0)

for device in physical:
    model_name = device.get("modelName", "")
    name = device.get("name", "")
    if "iPad" in model_name or "iPad" in name:
        print(device["identifier"])
        sys.exit(0)

if physical:
    print(physical[0]["identifier"])
    sys.exit(0)

sys.exit(1)
PY
}

load_env_files

ensure_required_tool xcrun
ensure_required_tool python3

export GROW_IOS_BUNDLE_ID="${GROW_IOS_BUNDLE_ID:-com.confusionlab.grow.kids}"

DEVICE_ID="$(pick_device_id || true)"
if [ -z "$DEVICE_ID" ]; then
  echo "No connected physical iOS device found. Connect and unlock your iPad, then trust this Mac if needed." >&2
  exit 1
fi

echo "Launching $GROW_IOS_BUNDLE_ID on device $DEVICE_ID..."
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$GROW_IOS_BUNDLE_ID"

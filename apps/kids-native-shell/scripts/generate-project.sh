#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$APP_DIR/../.." && pwd)"
PROJECT_FILE="$APP_DIR/GrowKids.xcodeproj/project.pbxproj"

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

export GROW_CLERK_PUBLISHABLE_KEY="${GROW_CLERK_PUBLISHABLE_KEY:-${EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:-}}"
export GROW_CONVEX_URL="${GROW_CONVEX_URL:-${EXPO_PUBLIC_CONVEX_URL:-${CONVEX_URL:-}}}"
export GROW_RELEASE_CHANNEL="${GROW_RELEASE_CHANNEL:-development}"
export GROW_APP_SCHEME="${GROW_APP_SCHEME:-grow-kids}"
export GROW_IOS_BUNDLE_ID="${GROW_IOS_BUNDLE_ID:-com.confusionlab.grow.kids}"

PREVIOUS_PROJECT_FILE=""
if [ -f "$PROJECT_FILE" ]; then
  PREVIOUS_PROJECT_FILE="$(mktemp)"
  cp "$PROJECT_FILE" "$PREVIOUS_PROJECT_FILE"
fi

cleanup() {
  if [ -n "$PREVIOUS_PROJECT_FILE" ] && [ -f "$PREVIOUS_PROJECT_FILE" ]; then
    rm -f "$PREVIOUS_PROJECT_FILE"
  fi
}

trap cleanup EXIT

run_pod_install() {
  local max_attempts=2
  local attempt=1

  while [ "$attempt" -le "$max_attempts" ]; do
    if bash "$SCRIPT_DIR/pod-install-safe.sh"; then
      return 0
    fi

    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "pod install failed after $attempt attempts." >&2
      return 1
    fi

    echo "pod install failed on attempt $attempt. Cleaning CocoaPods outputs and retrying..." >&2
    rm -rf "$APP_DIR/Pods" "$APP_DIR/Podfile.lock"
    attempt=$((attempt + 1))
  done
}

cd "$APP_DIR"
xcodegen generate
if [ -n "$PREVIOUS_PROJECT_FILE" ]; then
  python3 "$SCRIPT_DIR/apply_local_settings.py" "$PROJECT_FILE" "$PREVIOUS_PROJECT_FILE"
else
  python3 "$SCRIPT_DIR/apply_local_settings.py" "$PROJECT_FILE"
fi

if [ "${GROW_IOS_SKIP_POD_INSTALL:-0}" = "1" ]; then
  echo "Skipping pod install."
elif [ -f "$APP_DIR/Podfile" ]; then
  run_pod_install
fi

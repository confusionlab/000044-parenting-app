#!/bin/bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$APP_DIR/../.." && pwd)"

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
if [ -z "${GROW_IOS_DEVELOPMENT_TEAM:-}" ] && command -v security >/dev/null 2>&1; then
  GROW_IOS_DEVELOPMENT_TEAM="$(
    security find-identity -v -p codesigning 2>/dev/null \
      | sed -n 's/.*(\([A-Z0-9]\{10\}\))".*/\1/p' \
      | head -n 1
  )"
  export GROW_IOS_DEVELOPMENT_TEAM
fi

run_pod_install() {
  local max_attempts=2
  local attempt=1

  while [ "$attempt" -le "$max_attempts" ]; do
    if pod install; then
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
python3 "$SCRIPT_DIR/apply_local_settings.py" "$APP_DIR/GrowKids.xcodeproj/project.pbxproj"

if [ -f "$APP_DIR/Podfile" ]; then
  run_pod_install
fi

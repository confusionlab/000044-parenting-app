#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$PROJECT_ROOT/../.." && pwd)"
EXPORT_PATH="${GROW_IOS_EXPORT_PATH:-$PROJECT_ROOT/Builds/iOS}"
VENDOR_PATH="${GROW_NATIVE_VENDOR_PATH:-$REPO_ROOT/apps/kids-native-shell/Vendor/Unity}"

if [ -z "${UNITY_BIN:-}" ]; then
  LATEST_UNITY_BIN="$(
    find /Applications/Unity/Hub/Editor \
      -maxdepth 5 \
      -path '*/Unity.app/Contents/MacOS/Unity' \
      -type f \
      2>/dev/null \
      | sort -V \
      | tail -n 1
  )"
  UNITY_BIN="${LATEST_UNITY_BIN:-}"
fi

if [ ! -x "$UNITY_BIN" ]; then
  echo "Unity binary not found at $UNITY_BIN" >&2
  exit 1
fi

mkdir -p "$EXPORT_PATH"
mkdir -p "$VENDOR_PATH"

export GROW_IOS_EXPORT_PATH="$EXPORT_PATH"
export GROW_NATIVE_VENDOR_PATH="$VENDOR_PATH"

"$UNITY_BIN" \
  -batchmode \
  -quit \
  -projectPath "$PROJECT_ROOT" \
  -executeMethod ConfusionLab.Grow.Editor.GrowIosLibraryExporter.ExportIOSLibrary \
  -logFile -

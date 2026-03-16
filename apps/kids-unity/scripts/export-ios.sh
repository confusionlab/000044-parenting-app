#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$PROJECT_ROOT/../.." && pwd)"
UNITY_BIN="${UNITY_BIN:-/Applications/Unity/Hub/Editor/6000.0.69f1/Unity.app/Contents/MacOS/Unity}"
EXPORT_PATH="${GROW_IOS_EXPORT_PATH:-$PROJECT_ROOT/Builds/iOS}"
VENDOR_PATH="${GROW_NATIVE_VENDOR_PATH:-$REPO_ROOT/apps/kids-native-shell/Vendor/Unity}"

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

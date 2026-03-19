#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$APP_DIR/../.." && pwd)"
PROJECT_FILE="$APP_DIR/GrowKids.xcodeproj/project.pbxproj"
WORKSPACE_DIR="$APP_DIR/GrowKids.xcworkspace"
PODS_PROJECT_FILE="$APP_DIR/Pods/Pods.xcodeproj/project.pbxproj"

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

full_regeneration_is_required() {
  local input
  local inputs=(
    "$APP_DIR/project.yml"
    "$APP_DIR/Podfile"
    "$SCRIPT_DIR/generate-project.sh"
    "$SCRIPT_DIR/apply_local_settings.py"
    "$SCRIPT_DIR/pod-install-safe.sh"
    "$SCRIPT_DIR/cocoapods-null-path-guard.rb"
  )

  for input in "${inputs[@]}"; do
    if [ -e "$input" ] && find "$input" -type f -newer "$PROJECT_FILE" -print -quit | grep -q .; then
      return 0
    fi
  done

  return 1
}

project_is_stale() {
  local inputs=(
    "$APP_DIR/Sources"
    "$APP_DIR/react-native/assets/fonts"
  )

  for input in "${inputs[@]}"; do
    if [ -e "$input" ] && find "$input" -type f -newer "$PROJECT_FILE" -print -quit | grep -q .; then
      return 0
    fi
  done

  return 1
}

load_env_files

if [ "${GROW_IOS_REGENERATE_PROJECT:-0}" = "1" ] || [ ! -d "$WORKSPACE_DIR" ] || [ ! -f "$PROJECT_FILE" ]; then
  echo "Generating Xcode project..."
  bash "$SCRIPT_DIR/generate-project.sh"
elif [ ! -f "$PODS_PROJECT_FILE" ] || full_regeneration_is_required; then
  echo "Regenerating Xcode project and pods..."
  bash "$SCRIPT_DIR/generate-project.sh"
elif project_is_stale; then
  echo "Regenerating stale Xcode project..."
  GROW_IOS_SKIP_POD_INSTALL=1 bash "$SCRIPT_DIR/generate-project.sh"
else
  echo "Reusing existing Xcode project and signing settings."
fi

if [ -f "$PROJECT_FILE" ]; then
  python3 "$SCRIPT_DIR/apply_local_settings.py" "$PROJECT_FILE"
fi

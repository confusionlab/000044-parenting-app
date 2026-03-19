#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$APP_DIR/../.." && pwd)"
UNITY_DIR="$REPO_ROOT/apps/kids-unity"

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

ensure_metro() {
  local metro_log_dir="$APP_DIR/build/logs"
  local metro_log_path="$metro_log_dir/metro.log"

  mkdir -p "$metro_log_dir"

  if curl --silent --fail http://127.0.0.1:8081/status >/dev/null 2>&1; then
    echo "Metro already running on :8081"
    return
  fi

  echo "Starting Metro in background..."
  nohup pnpm metro >"$metro_log_path" 2>&1 &
  local metro_pid=$!

  for _ in $(seq 1 30); do
    if curl --silent --fail http://127.0.0.1:8081/status >/dev/null 2>&1; then
      echo "Metro started (pid $metro_pid)"
      return
    fi
    sleep 1
  done

  echo "Metro did not become ready. Check $metro_log_path" >&2
  exit 1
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

current_project_development_team() {
  python3 - "$APP_DIR/GrowKids.xcodeproj/project.pbxproj" <<'PY'
from pathlib import Path
import re
import sys

project_file = Path(sys.argv[1])
if not project_file.exists():
    sys.exit(0)

text = project_file.read_text()
blocks = re.findall(
    r"isa = XCBuildConfiguration;.*?buildSettings = \{(.*?)\};\s*name = [^;]+;\s*\};",
    text,
    flags=re.DOTALL,
)

for block in blocks:
    if "INFOPLIST_FILE = Sources/App/Info.plist;" not in block:
        continue
    match = re.search(r'DEVELOPMENT_TEAM = "?([^";]*)"?;', block)
    if match and match.group(1).strip():
        print(match.group(1).strip())
        sys.exit(0)
PY
}

infer_development_team() {
  python3 - "$GROW_IOS_BUNDLE_ID" <<'PY'
import datetime as dt
import glob
import os
import plistlib
import re
import subprocess
import sys

bundle_id = sys.argv[1]
profiles_dir = os.path.expanduser("~/Library/Developer/Xcode/UserData/Provisioning Profiles")

def application_identifier_matches(application_identifier: str, bundle_id: str) -> bool:
    if not application_identifier or "." not in application_identifier:
        return False
    _, _, profile_bundle_id = application_identifier.partition(".")
    if profile_bundle_id == "*":
        return True
    if profile_bundle_id.endswith(".*"):
        return bundle_id.startswith(profile_bundle_id[:-1])
    return profile_bundle_id == bundle_id

profile_teams = set()
if os.path.isdir(profiles_dir):
    now = dt.datetime.now(dt.timezone.utc)
    for profile_path in glob.glob(os.path.join(profiles_dir, "*.mobileprovision")):
        try:
            profile_data = subprocess.check_output(
                ["security", "cms", "-D", "-i", profile_path],
                stderr=subprocess.DEVNULL,
            )
            profile = plistlib.loads(profile_data)
        except Exception:
            continue

        expiration = profile.get("ExpirationDate")
        if expiration is not None:
            if expiration.tzinfo is None:
                expiration = expiration.replace(tzinfo=dt.timezone.utc)
            else:
                expiration = expiration.astimezone(dt.timezone.utc)
        if expiration is not None and expiration <= now:
            continue

        team_ids = profile.get("TeamIdentifier") or []
        entitlements = profile.get("Entitlements") or {}
        application_identifier = entitlements.get("application-identifier", "")

        if team_ids and application_identifier_matches(application_identifier, bundle_id):
            profile_teams.add(team_ids[0])

if len(profile_teams) == 1:
    print(sorted(profile_teams)[0])
    sys.exit(0)

try:
    output = subprocess.check_output(
        ["security", "find-identity", "-v", "-p", "codesigning"],
        text=True,
        stderr=subprocess.STDOUT,
    )
except subprocess.CalledProcessError:
    sys.exit(0)

teams = sorted(
    {
        match.group(1)
        for match in re.finditer(r"Apple Development: .* \(([A-Z0-9]+)\)", output)
    }
)

if len(teams) == 1:
    print(teams[0])
PY
}

load_env_files

ensure_required_tool pnpm
ensure_required_tool xcodebuild
ensure_required_tool xcrun
ensure_required_tool curl
ensure_required_tool python3
ensure_required_tool security

export GROW_CLERK_PUBLISHABLE_KEY="${GROW_CLERK_PUBLISHABLE_KEY:-${EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:-}}"
export GROW_CONVEX_URL="${GROW_CONVEX_URL:-${EXPO_PUBLIC_CONVEX_URL:-${CONVEX_URL:-}}}"
export GROW_RELEASE_CHANNEL="${GROW_RELEASE_CHANNEL:-development}"
export GROW_APP_SCHEME="${GROW_APP_SCHEME:-grow-kids}"
export GROW_IOS_BUNDLE_ID="${GROW_IOS_BUNDLE_ID:-com.confusionlab.grow.kids}"

cd "$APP_DIR"

DEVICE_ID="$(pick_device_id || true)"
if [ -z "$DEVICE_ID" ]; then
  echo "No connected physical iOS device found. Connect and unlock your iPad, then trust this Mac if needed." >&2
  exit 1
fi

DERIVED_DATA_PATH="${GROW_IOS_DERIVED_DATA_PATH:-$APP_DIR/build/DerivedData}"
SOURCE_PACKAGES_PATH="${GROW_IOS_SOURCE_PACKAGES_PATH:-$DERIVED_DATA_PATH/SourcePackages}"
APP_BUNDLE_PATH="$DERIVED_DATA_PATH/Build/Products/Debug-iphoneos/GrowKids.app"

echo "Using device: $DEVICE_ID"
PROJECT_DEVELOPMENT_TEAM="$(current_project_development_team || true)"
RESOLVED_DEVELOPMENT_TEAM="$PROJECT_DEVELOPMENT_TEAM"

if [ "${GROW_IOS_FORCE_DEVELOPMENT_TEAM:-0}" = "1" ] && [ -n "${GROW_IOS_DEVELOPMENT_TEAM:-}" ]; then
  RESOLVED_DEVELOPMENT_TEAM="$GROW_IOS_DEVELOPMENT_TEAM"
elif [ -z "$RESOLVED_DEVELOPMENT_TEAM" ]; then
  RESOLVED_DEVELOPMENT_TEAM="$(infer_development_team || true)"
fi

if [ -n "$RESOLVED_DEVELOPMENT_TEAM" ]; then
  echo "Using development team: $RESOLVED_DEVELOPMENT_TEAM"
fi

echo "Exporting Unity iOS library..."
GROW_IOS_SKIP_SIMULATOR_EXPORT=1 pnpm --dir "$UNITY_DIR" export:ios

bash "$SCRIPT_DIR/ensure-project.sh"

echo "Resolving Xcode packages..."
pnpm project:resolve

ensure_metro

echo "Building GrowKids for the connected iOS device..."

XCODEBUILD_ARGS=(
  -workspace GrowKids.xcworkspace
  -scheme GrowKids
  -configuration Debug
  -destination "id=$DEVICE_ID"
  -derivedDataPath "$DERIVED_DATA_PATH"
  -clonedSourcePackagesDirPath "$SOURCE_PACKAGES_PATH"
  -allowProvisioningUpdates
  -allowProvisioningDeviceRegistration
  GROW_CLERK_PUBLISHABLE_KEY="$GROW_CLERK_PUBLISHABLE_KEY"
  GROW_CONVEX_URL="$GROW_CONVEX_URL"
  GROW_RELEASE_CHANNEL="$GROW_RELEASE_CHANNEL"
  GROW_APP_SCHEME="$GROW_APP_SCHEME"
  build
)

if [ -n "${GROW_IOS_BUNDLE_ID:-}" ]; then
  XCODEBUILD_ARGS+=(PRODUCT_BUNDLE_IDENTIFIER="$GROW_IOS_BUNDLE_ID")
fi

if [ -n "$RESOLVED_DEVELOPMENT_TEAM" ]; then
  XCODEBUILD_ARGS+=(DEVELOPMENT_TEAM="$RESOLVED_DEVELOPMENT_TEAM")
fi

xcodebuild "${XCODEBUILD_ARGS[@]}"

if [ ! -d "$APP_BUNDLE_PATH" ]; then
  echo "Expected app bundle missing at $APP_BUNDLE_PATH" >&2
  exit 1
fi

echo "Installing app on device..."
xcrun devicectl device install app --device "$DEVICE_ID" "$APP_BUNDLE_PATH"

echo "Launching app on device..."
LAUNCH_LOG="$(mktemp)"
set +e
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$GROW_IOS_BUNDLE_ID" 2>&1 | tee "$LAUNCH_LOG"
LAUNCH_EXIT_CODE=${PIPESTATUS[0]}
set -e

if [ "$LAUNCH_EXIT_CODE" -ne 0 ]; then
  if grep -qi "could not be unlocked\|Unable to launch .* because the device was not, or could not be, unlocked\|BSErrorCodeDescription = Locked" "$LAUNCH_LOG"; then
    echo
    echo "The app was installed successfully, but the device was locked during launch."
    echo "Unlock the iPad and run 'pnpm ios:launch' from $APP_DIR, or open the app manually on the device."
    rm -f "$LAUNCH_LOG"
    exit 0
  fi

  rm -f "$LAUNCH_LOG"
  exit "$LAUNCH_EXIT_CODE"
fi

rm -f "$LAUNCH_LOG"

echo
echo "GrowKids is running on the connected iOS device."
echo "Metro logs: $APP_DIR/build/logs/metro.log"

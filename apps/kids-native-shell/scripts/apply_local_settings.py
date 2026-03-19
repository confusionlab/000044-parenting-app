#!/usr/bin/env python3

from __future__ import annotations

import os
import re
import sys
from pathlib import Path


def escape_pbxproj(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def replace_setting(text: str, key: str, value: str) -> str:
    replacement = f'{key} = "{escape_pbxproj(value)}";'
    pattern = re.compile(rf"{re.escape(key)} = [^;]*;")
    return pattern.sub(replacement, text)


def read_setting(text: str, key: str) -> str | None:
    match = re.search(rf"{re.escape(key)} = \"?([^\";]*)\"?;", text)
    if match is None:
        return None
    return match.group(1)


def read_app_target_development_team(text: str) -> str | None:
    configuration_blocks = re.findall(
        r"isa = XCBuildConfiguration;.*?buildSettings = \{(.*?)\};\s*name = [^;]+;\s*\};",
        text,
        flags=re.DOTALL,
    )

    for block in configuration_blocks:
        if "INFOPLIST_FILE = Sources/App/Info.plist;" not in block:
            continue
        development_team = read_setting(block, "DEVELOPMENT_TEAM")
        if development_team:
            return development_team

    return None


def main() -> int:
    if len(sys.argv) not in {2, 3}:
        raise SystemExit("usage: apply_local_settings.py <project.pbxproj> [previous_project.pbxproj]")

    pbxproj_path = Path(sys.argv[1])
    text = pbxproj_path.read_text()
    previous_text = ""
    if len(sys.argv) == 3:
        previous_path = Path(sys.argv[2])
        if previous_path.exists():
            previous_text = previous_path.read_text()

    settings = {
        "GROW_CLERK_PUBLISHABLE_KEY": os.environ.get("GROW_CLERK_PUBLISHABLE_KEY", ""),
        "GROW_CONVEX_URL": os.environ.get("GROW_CONVEX_URL", ""),
        "GROW_RELEASE_CHANNEL": os.environ.get("GROW_RELEASE_CHANNEL", "development"),
        "GROW_APP_SCHEME": os.environ.get("GROW_APP_SCHEME", "grow-kids"),
        "PRODUCT_BUNDLE_IDENTIFIER": os.environ.get("GROW_IOS_BUNDLE_ID", "com.confusionlab.grow.kids"),
    }

    force_team_override = os.environ.get("GROW_IOS_FORCE_DEVELOPMENT_TEAM", "0") == "1"
    development_team = ""

    if force_team_override:
        development_team = os.environ.get("GROW_IOS_DEVELOPMENT_TEAM", "")
    elif previous_text:
        development_team = read_app_target_development_team(previous_text) or ""

    if development_team:
        settings["DEVELOPMENT_TEAM"] = development_team

    for key, value in settings.items():
        text = replace_setting(text, key, value)

    pbxproj_path.write_text(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

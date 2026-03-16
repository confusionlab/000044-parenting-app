# Grow Kids Unity Project

This Unity project is the child runtime.

## Current setup

- Unity version is pinned in `ProjectSettings/ProjectVersion.txt`.
- Shared runtime/editor code lives in the local UPM package at:

```text
unity-packages/com.confusionlab.grow.runtime
```

- iOS export is copied into:

```text
apps/kids-native-shell/Vendor/Unity
```

## Export the iOS library

```bash
pnpm --filter @repo/kids-unity export:ios
```

Set `UNITY_BIN` if your Unity LTS install is in a non-default location.

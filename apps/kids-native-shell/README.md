# Grow Kids Native Shell

This app is the iOS-native container for the child experience.

Responsibilities:

- Own Clerk authentication.
- Own Convex connectivity.
- Let the signed-in parent choose which child profile this device should use.
- Persist the latest child bootstrap payload to disk for Unity.
- Receive Unity intents and forward them to Convex mutations.
- Dynamically launch Unity when an exported runtime is embedded.
- Host the React Native child menu when the Unity world asks for app-style UI.

## Generate the Xcode project

Install `xcodegen` first if it is not already available on your machine.
Install CocoaPods too, because the child menu now runs through a brownfield React Native surface inside the shell.

```bash
pnpm --filter @repo/kids-native-shell project:generate
pnpm --filter @repo/kids-native-shell project:resolve
```

`project:generate` now keeps CocoaPods in sync too, so the generated `.xcworkspace` is ready for React Native builds immediately after generation.

## One-command local run

From `apps/kids-native-shell`, use:

```bash
pnpm ios:dev
```

That command will:

- export the Unity iOS library into `Vendor/Unity`
- reuse the existing Xcode project and signing settings by default
- resolve Swift packages
- start Metro in the background if it is not already running
- boot an iOS simulator
- build the Debug app for that simulator
- install and launch the app

Optional env overrides:

- `GROW_IOS_SIMULATOR_NAME`
- `GROW_IOS_SIMULATOR_ID`

## React Native-only loop

When you are only editing the React Native menu, use:

```bash
pnpm rn:dev
```

Then leave the app installed on the device and just reload the menu. You do not need to rerun Unity export, Xcode project generation, or the full device build for JS/TS-only menu changes.

## One-command real iPad run

For real Unity and full-device testing, use:

```bash
pnpm ios:device
```

That command will:

- export the Unity iOS library into `Vendor/Unity`
- reuse the existing Xcode project and signing settings by default
- resolve Swift packages
- start Metro in the background if it is not already running
- build a Debug device app for a connected physical iOS device
- install it to the device
- launch it on device

By default it prefers a connected iPad. Optional env overrides:

- `GROW_IOS_DEVICE_NAME`
- `GROW_IOS_DEVICE_ID`
- `GROW_IOS_DEVELOPMENT_TEAM`

Real-device notes:

- the iPad must be connected, unlocked, and trusted
- Xcode signing must be set up on this Mac
- normal `pnpm ios:device` will not overwrite your Xcode-selected development team
- if you want a fresh regenerated project, use `pnpm ios:device:full`
- regenerated projects preserve the current `DEVELOPMENT_TEAM` from the existing `.xcodeproj`
- only force `DEVELOPMENT_TEAM` from env when you explicitly set `GROW_IOS_FORCE_DEVELOPMENT_TEAM=1`
- if automatic signing cannot create a profile for the default bundle id, override `GROW_IOS_BUNDLE_ID` with a unique personal dev id such as `com.<yourname>.growkids.dev`

## Build with real env

The child shell reads its settings from:

- the current shell or Xcode run environment
- or the generated Info.plist build settings

For local development, `project:generate` now reads values from the repo env files automatically:

- `/.env.local`
- `/apps/native/.env.local`
- `/apps/kids-native-shell/.env.local`

The safest flow is still to regenerate the Xcode project before opening it, so the child shell project gets fresh local settings baked in.

Required keys:

- `GROW_CLERK_PUBLISHABLE_KEY`
- `GROW_CONVEX_URL`
- `GROW_RELEASE_CHANNEL`
- `GROW_APP_SCHEME`
- `GROW_IOS_BUNDLE_ID`

`GROW_APP_SCHEME` is only used for the Clerk auth callback URL. The child app no longer depends on parent-app launch deep links.

Example:

```bash
pnpm --filter @repo/kids-native-shell project:generate
pnpm --filter @repo/kids-native-shell project:resolve
pnpm --filter @repo/kids-native-shell metro
open GrowKids.xcworkspace
```

## What Needs A Rebuild

- React Native menu code only: keep Metro running and reload the app. No Unity export or Xcode rebuild needed.
- Native shell Swift/Obj-C, `project.yml`, Podfile, or dependency changes: rerun `pnpm ios:dev`.
- Unity C# or Unity-authored assets/content that ship through the embedded iOS export: rerun `pnpm ios:device` for real hardware testing, or `pnpm ios:dev` for simulator testing.
- Env changes that affect generated build settings: rerun at least `pnpm project:generate`, and `pnpm ios:dev` is the safest full reset.

If you open Xcode from Finder instead, add the same keys to `GrowKids > Edit Scheme > Run > Arguments > Environment Variables`.

To build from the terminal:

```bash
export GROW_CLERK_PUBLISHABLE_KEY="$EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY"
export GROW_CONVEX_URL="$EXPO_PUBLIC_CONVEX_URL"
pnpm --filter @repo/kids-native-shell build
```

## Child shell surfaces

The child shell is now the host for two full-screen runtimes:

- Unity for world mode
- React Native for the detached full-screen menu

The shell owns switching between them. Unity stays resident in memory; opening the menu pauses Unity, hides the Unity window, and brings the shell window back to the front with the React Native menu. Closing the menu returns to the already-loaded Unity runtime.

## Expected Unity export location

The iOS build embeds Unity from:

```text
apps/kids-native-shell/Vendor/Unity
```

The export pipeline builds and copies:

- `UnityFramework.framework`
- `Data/`

into that folder before the iOS build runs.

# Grow Kids Native Shell

This app is the iOS-native container for the Unity child experience.

Responsibilities:

- Own Clerk authentication.
- Own Convex connectivity.
- Parse launch deep links from the parent app.
- Persist the latest child bootstrap payload to disk for Unity.
- Receive Unity intents and forward them to Convex mutations.
- Dynamically launch Unity when an exported runtime is embedded.

## Generate the Xcode project

Install `xcodegen` first if it is not already available on your machine.

```bash
pnpm --filter @repo/kids-native-shell project:generate
pnpm --filter @repo/kids-native-shell project:resolve
```

## Build with real env

The iOS build reads the child-app settings from shell env:

- `GROW_CLERK_PUBLISHABLE_KEY`
- `GROW_CONVEX_URL`
- `GROW_RELEASE_CHANNEL`
- `GROW_APP_SCHEME`
- `GROW_PARENT_APP_SCHEME`
- `GROW_IOS_BUNDLE_ID`

Example:

```bash
export GROW_CLERK_PUBLISHABLE_KEY="$EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY"
export GROW_CONVEX_URL="$EXPO_PUBLIC_CONVEX_URL"
pnpm --filter @repo/kids-native-shell build
```

## Expected Unity export location

The iOS build embeds Unity from:

```text
apps/kids-native-shell/Vendor/Unity
```

The export pipeline builds and copies:

- `UnityFramework.framework`
- `Data/`

into that folder before the iOS build runs.

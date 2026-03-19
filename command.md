# Command Guide

Main commands to use in this repo, grouped by the folder you should run them from.

## Repo Root

Folder: `/Users/kihaahn/code/0044-parenting-app`

| Command                      | Use                                                                  |
| ---------------------------- | -------------------------------------------------------------------- |
| `pnpm install`               | Install all workspace dependencies.                                  |
| `pnpm dev`                   | Run the repo-wide dev pipelines in parallel.                         |
| `pnpm build`                 | Run builds across the workspace.                                     |
| `pnpm typecheck`             | Run typecheck across the workspace.                                  |
| `pnpm lint`                  | Run lint across the workspace.                                       |
| `pnpm test`                  | Run tests across the workspace.                                      |
| `pnpm test:e2e`              | Run Playwright end-to-end tests.                                     |
| `pnpm format`                | Format the repo with Prettier.                                       |
| `pnpm clean`                 | Run workspace clean tasks.                                           |
| `pnpm convex:dev`            | Start Convex against the configured remote project.                  |
| `pnpm convex:local`          | Start Convex in local mode.                                          |
| `pnpm convex:codegen`        | Regenerate Convex types.                                             |
| `pnpm convex:deploy`         | Deploy Convex.                                                       |
| `pnpm convex:push`           | Alias for `pnpm convex:deploy`.                                      |
| `pnpm kids:unity:export:ios` | Export the Unity iOS runtime into the child shell vendor folder.     |
| `pnpm kids:shell:generate`   | Generate the child shell Xcode project.                              |
| `pnpm kids:shell:resolve`    | Resolve child shell Swift packages.                                  |
| `pnpm kids:shell:build`      | Build the child shell for generic iOS.                               |
| `pnpm assets:sync:ui-native` | Sync shared UI assets and fonts into the native, shell, web, and Unity targets. |
| `pnpm game-world:compile`    | Compile authored game-world content and validate local image assets. |

## Parent Native App

Folder: `/Users/kihaahn/code/0044-parenting-app/apps/native`

| Command           | Use                                                 |
| ----------------- | --------------------------------------------------- |
| `pnpm dev`        | Start Expo for the parent app.                      |
| `pnpm dev:client` | Start Expo in dev-client mode.                      |
| `pnpm ios`        | Run the parent app on iOS.                          |
| `pnpm ios:all`    | Run the parent app on multiple iOS targets.         |
| `pnpm android`    | Run the parent app on Android.                      |
| `pnpm web`        | Run the parent app in the browser through Expo web. |
| `pnpm test`       | Run parent native tests.                            |
| `pnpm typecheck`  | Typecheck the parent native app.                    |
| `pnpm lint`       | Lint the parent native app.                         |

## Parent Web App

Folder: `/Users/kihaahn/code/0044-parenting-app/apps/web`

| Command          | Use                               |
| ---------------- | --------------------------------- |
| `pnpm dev`       | Start the Next.js parent web app. |
| `pnpm build`     | Build the Next.js app.            |
| `pnpm start`     | Run the built Next.js app.        |
| `pnpm typecheck` | Typecheck the web app.            |
| `pnpm lint`      | Lint the web app.                 |
| `pnpm test`      | Run web tests.                    |

## Kids Native Shell

Folder: `/Users/kihaahn/code/0044-parenting-app/apps/kids-native-shell`

| Command                 | Use                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm rn:dev`           | Start Metro only, or reuse the existing Metro server if one is already running. Best loop for React Native menu JS/TS work. |
| `pnpm rn:status`        | Check whether Metro is running on port `8081`.                                                                              |
| `pnpm rn:stop`          | Stop the Metro process on port `8081`.                                                                                      |
| `pnpm ios:device`       | Export Unity, reuse the current Xcode project/signing, build for a connected iPad/iPhone, install, and launch.              |
| `pnpm ios:device:full`  | Same as `ios:device`, but force a fresh Xcode project regeneration first. Use this only when you want a clean regenerate.   |
| `pnpm ios:launch`       | Launch the already-installed child shell app on the connected physical device.                                              |
| `pnpm ios:dev`          | Export Unity, reuse the current Xcode project/signing, build for the iOS Simulator, install, and launch.                    |
| `pnpm ios:dev:full`     | Same as `ios:dev`, but force a fresh Xcode project regeneration first.                                                      |
| `pnpm project:generate` | Generate the Xcode project and run CocoaPods.                                                                               |
| `pnpm project:resolve`  | Resolve Swift packages for the Xcode workspace.                                                                             |
| `pnpm project:pods`     | Run `pod install` directly.                                                                                                 |
| `pnpm build`            | Generic iOS build without device install/launch.                                                                            |
| `pnpm metro`            | Start Metro directly.                                                                                                       |
| `pnpm typecheck`        | Typecheck the shell TypeScript.                                                                                             |
| `pnpm clean`            | Remove `GrowKids.xcodeproj` and shell derived data.                                                                         |

Notes:

- `pnpm ios:device` is the normal real-iPad command.
- `pnpm ios:device` now preserves your existing Xcode-selected development team by default.
- `pnpm ios:device:full` is the heavier "regenerate everything" path.
- If you are only editing the RN menu, use `pnpm rn:dev` and reload the installed app instead of rerunning the full device flow.

## Kids Unity

Folder: `/Users/kihaahn/code/0044-parenting-app/apps/kids-unity`

| Command           | Use                                                       |
| ----------------- | --------------------------------------------------------- |
| `pnpm export:ios` | Export the Unity iOS runtime/library for the child shell. |
| `pnpm typecheck`  | Sanity check that the Unity project exists.               |
| `pnpm lint`       | Sanity check that the Unity package manifest exists.      |
| `pnpm clean`      | Remove Unity `Builds`.                                    |

Notes:

- Real device testing usually means: set signing in Xcode once, then use `pnpm ios:device` from `apps/kids-native-shell`.
- Simulator export can fail independently of device export; real-device builds can still work even if simulator framework generation is unavailable.

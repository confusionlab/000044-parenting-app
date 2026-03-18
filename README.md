# Parenting App

Monorepo for the parent apps, Convex backend, and the Unity-based child app stack.

## Apps

- `apps/web`: Next.js parent dashboard
- `apps/native`: Expo parent app and child-app launcher
- `apps/kids-native-shell`: iOS-native child app shell that hosts Unity
- `apps/kids-unity`: Unity project for the child experience
- `packages/convex`: Convex backend, generated API client, and auth wiring

## Setup

1. Install dependencies:

```sh
pnpm install
```

2. Copy the environment template and fill in real values:

```sh
cp .env.example .env.local
```

Required values:

- `CLERK_JWT_ISSUER_DOMAIN`
- `CLERK_FRONTEND_API_URL`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_CONVEX_URL`
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `EXPO_PUBLIC_CONVEX_URL`
- `EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY`
- `EXPO_PUBLIC_KIDS_APP_SCHEME`
- `GROW_CLERK_PUBLISHABLE_KEY`
- `GROW_CONVEX_URL`

Optional values:

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`
- `R2_ASSET_PREFIX`
- `GAME_WORLD_ASSET_BASE_URL`
- `EXPO_PUBLIC_GAME_WORLD_ASSET_BASE_URL`

Set either `CLERK_JWT_ISSUER_DOMAIN` or `CLERK_FRONTEND_API_URL` to your Clerk Frontend API URL. That value must exist both locally and in the Convex deployment environment before `convex deploy` can succeed.

3. Run Convex from the repo root:

```sh
pnpm convex:codegen
pnpm convex:dev
pnpm convex:deploy
```

`pnpm convex:push` is an alias for `pnpm convex:deploy`.

If Convex reports `No auth provider found matching the given token`, the backend auth provider is out of sync with the token your client is sending. Confirm that:

- your Clerk publishable key belongs to the same Clerk instance as the issuer URL
- your Clerk JWT template is named `convex`
- the Convex deployment has been resynced after auth config or env changes with `pnpm convex:dev` or `pnpm convex:deploy`

## Notes

- The repo root is the canonical Convex CLI entrypoint via [convex.json](/Users/kihaahn/code/0044-parenting-app/convex.json).
- Convex functions live in `packages/convex/convex`.
- The backend will fail fast if `CLERK_JWT_ISSUER_DOMAIN` is missing instead of using a fake auth domain.
- File-backed CDN assets live in [packages/game-world-content/assets-source](/Users/kihaahn/code/0044-parenting-app/packages/game-world-content/assets-source) and sync to R2 with `pnpm assets:sync`.
- The old standalone `world-editor` app is retired. Any remaining non-Unity content, export, or release tooling should live in `packages/tooling`, `packages/game-world-content`, or the Unity project/package workflow instead.
- The child app architecture is `native iOS shell + Unity runtime + Convex backend`.
- Generate and build the child shell with `pnpm kids:shell:generate`, `pnpm kids:shell:resolve`, and `pnpm kids:shell:build`.
- Export the Unity runtime into the shell with `pnpm kids:unity:export:ios`.

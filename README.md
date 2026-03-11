# Parenting App

Monorepo for the parenting rewards app, kid world renderer, and local world editor.

## Apps

- `apps/web`: Next.js parent dashboard
- `apps/native`: Expo parent and kid experience
- `apps/world-editor`: local JSONC content editor and compiler preview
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
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_CONVEX_URL`
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `EXPO_PUBLIC_CONVEX_URL`
- `EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY`

Optional values:

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`

`CLERK_JWT_ISSUER_DOMAIN` must exist both in your local environment and in the Convex deployment environment before `convex deploy` can succeed.

3. Run Convex from the repo root:

```sh
pnpm convex:codegen
pnpm convex:dev
pnpm convex:deploy
```

`pnpm convex:push` is an alias for `pnpm convex:deploy`.

## Notes

- The repo root is the canonical Convex CLI entrypoint via [convex.json](/Users/kihaahn/code/0044-parenting-app/convex.json).
- Convex functions live in `packages/convex/convex`.
- The backend will fail fast if `CLERK_JWT_ISSUER_DOMAIN` is missing instead of using a fake auth domain.

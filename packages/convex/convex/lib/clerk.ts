function normalizeIssuerDomain(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function isConvexHostedDomain(value: string): boolean {
  return (
    value.startsWith("https://") &&
    (value.includes(".convex.cloud") || value.includes(".convex.site"))
  );
}

export function getClerkIssuerDomain(env: NodeJS.ProcessEnv = process.env): string {
  const configuredValue =
    env.CLERK_JWT_ISSUER_DOMAIN ?? env.CLERK_FRONTEND_API_URL;

  if (!configuredValue) {
    throw new Error(
      "Missing Clerk issuer domain. Set CLERK_JWT_ISSUER_DOMAIN or CLERK_FRONTEND_API_URL to your Clerk Frontend API URL, then rerun `pnpm convex:dev` or `pnpm convex:deploy` so the auth provider syncs to Convex.",
    );
  }

  const issuerDomain = normalizeIssuerDomain(configuredValue);

  if (isConvexHostedDomain(issuerDomain)) {
    throw new Error(
      `Invalid Clerk issuer domain "${issuerDomain}". Use your Clerk Frontend API URL instead of a Convex URL, then rerun \`pnpm convex:dev\` or \`pnpm convex:deploy\` so Convex resyncs auth providers.`,
    );
  }

  return issuerDomain;
}

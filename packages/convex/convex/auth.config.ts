const clerkIssuerDomain =
  process.env.CLERK_JWT_ISSUER_DOMAIN ?? process.env.CLERK_FRONTEND_API_URL;

if (!clerkIssuerDomain) {
  throw new Error(
    "Missing Clerk issuer domain. Set CLERK_JWT_ISSUER_DOMAIN or CLERK_FRONTEND_API_URL to your Clerk Frontend API URL, then rerun `pnpm convex:dev` or `pnpm convex:deploy` so the auth provider syncs to Convex.",
  );
}

export default {
  providers: [
    {
      domain: clerkIssuerDomain,
      applicationID: "convex",
    },
  ],
};

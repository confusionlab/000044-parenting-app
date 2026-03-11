import type { MutationCtx, QueryCtx } from "../_generated/server";

export async function requireIdentity(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Authentication required.");
  }
  return identity;
}

export async function requireMembership(ctx: QueryCtx | MutationCtx) {
  const identity = await requireIdentity(ctx);
  const membership = await ctx.db
    .query("memberships")
    .withIndex("by_identity", (query) => query.eq("identityToken", identity.tokenIdentifier))
    .first();

  if (!membership) {
    throw new Error("No family membership found for this account.");
  }

  return {
    identity,
    membership,
  };
}

export async function requireFamily(ctx: QueryCtx | MutationCtx, familyId: string) {
  const family = await ctx.db.query("families").withIndex("by_domain_id", (query) => query.eq("id", familyId)).unique();
  if (!family) {
    throw new Error("Family not found.");
  }
  return family;
}

export async function requireFamilyMembership(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
) {
  const { identity } = await requireMembership(ctx);
  const membership = await ctx.db
    .query("memberships")
    .withIndex("by_family_identity", (query) =>
      query.eq("familyId", familyId).eq("identityToken", identity.tokenIdentifier),
    )
    .unique();
  if (!membership) {
    throw new Error("You do not have access to this family.");
  }
  return membership;
}

import { createStableId } from "@repo/domain";

import type { MutationCtx, QueryCtx } from "../_generated/server";

const CONFIG_TABLES = [
  "categories",
  "pointTypes",
  "actionDefinitions",
  "ticketDefinitions",
  "aiProfiles",
] as const;

type ConfigTableName = (typeof CONFIG_TABLES)[number];

export async function getPublishedConfigVersion(ctx: QueryCtx | MutationCtx, familyId: string) {
  return ctx.db
    .query("configVersions")
    .withIndex("by_family_status", (query) =>
      query.eq("familyId", familyId).eq("status", "published"),
    )
    .first();
}

export async function getDraftConfigVersion(ctx: QueryCtx | MutationCtx, familyId: string) {
  return ctx.db
    .query("configVersions")
    .withIndex("by_family_status", (query) => query.eq("familyId", familyId).eq("status", "draft"))
    .first();
}

async function cloneTable(
  ctx: MutationCtx,
  tableName: ConfigTableName,
  familyId: string,
  fromVersionId: string,
  toVersionId: string,
) {
  const rows = await ctx.db
    .query(tableName)
    .withIndex("by_family_version", (query) =>
      query.eq("familyId", familyId).eq("configVersionId", fromVersionId),
    )
    .collect();

  for (const row of rows) {
    const rest = Object.fromEntries(
      Object.entries(row).filter(
        ([key]) => key !== "_creationTime" && key !== "_id",
      ),
    );
    await ctx.db.insert(tableName, {
      ...rest,
      configVersionId: toVersionId,
    } as never);
  }
}

export async function ensureDraftConfigVersion(ctx: MutationCtx, familyId: string) {
  const existing = await getDraftConfigVersion(ctx, familyId);
  if (existing) {
    return existing;
  }

  const published = await getPublishedConfigVersion(ctx, familyId);
  if (!published) {
    throw new Error("No published config version exists for this family.");
  }

  const draft = {
    id: createStableId("cfg"),
    familyId,
    label: "Draft",
    status: "draft" as const,
    createdAt: new Date().toISOString(),
  };
  await ctx.db.insert("configVersions", draft);

  for (const tableName of CONFIG_TABLES) {
    await cloneTable(ctx, tableName, familyId, published.id, draft.id);
  }

  return draft;
}

import { createStableId, type ResolvedPrivateImageMedia } from "@repo/domain";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { asResolvedPrivateImageMedia } from "./lib/serializers";

const MAX_PRIVATE_IMAGE_BYTES = 10 * 1024 * 1024;

async function assertOwnerScopeAccess(
  ctx: MutationCtx | QueryCtx,
  familyId: string,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
) {
  await requireFamilyMembership(ctx, familyId);

  if (ownerScopeType === "family_shared") {
    if (ownerScopeId !== familyId) {
      throw new Error("Family-shared media must belong to the current family.");
    }
    return;
  }

  const child = await ctx.db
    .query("children")
    .withIndex("by_domain_id", (query) => query.eq("id", ownerScopeId))
    .unique();
  if (!child || child.familyId !== familyId) {
    throw new Error("Child media can only be stored for a child in the current family.");
  }
}

async function resolveMediaUrls(
  ctx: QueryCtx,
  rows: Array<{
    id: string;
    familyId: string;
    ownerScopeType: "child" | "family_shared";
    ownerScopeId: string;
    storageId: unknown;
    filename: string;
    contentType: string;
    sizeBytes: number;
    createdAt: string;
    updatedAt: string;
    deletedAt?: string;
  }>,
): Promise<ResolvedPrivateImageMedia[]> {
  const resolved = await Promise.all(
    rows.map(async (row) =>
      asResolvedPrivateImageMedia({
        ...row,
        url: await ctx.storage.getUrl(row.storageId as never),
      }),
    ),
  );

  return resolved.sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

export const generateImageUploadUrl = mutation({
  args: {
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
  },
  handler: async (ctx, args) => {
    await assertOwnerScopeAccess(
      ctx,
      args.familyId,
      args.ownerScopeType,
      args.ownerScopeId,
    );

    return {
      uploadUrl: await ctx.storage.generateUploadUrl(),
    };
  },
});

export const finalizeImageUpload = mutation({
  args: {
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    sizeBytes: v.number(),
  },
  handler: async (ctx, args) => {
    await assertOwnerScopeAccess(
      ctx,
      args.familyId,
      args.ownerScopeType,
      args.ownerScopeId,
    );

    if (!args.contentType.startsWith("image/")) {
      throw new Error("Only image uploads are supported.");
    }

    if (!Number.isFinite(args.sizeBytes) || args.sizeBytes <= 0) {
      throw new Error("Image size is required.");
    }

    if (args.sizeBytes > MAX_PRIVATE_IMAGE_BYTES) {
      throw new Error("Images must be 10 MB or smaller.");
    }

    const now = new Date().toISOString();
    const mediaId = createStableId("media");
    await ctx.db.insert("privateImageMedia", {
      id: mediaId,
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      storageId: args.storageId,
      filename: args.filename,
      contentType: args.contentType,
      sizeBytes: Math.floor(args.sizeBytes),
      createdAt: now,
      updatedAt: now,
    });

    return { mediaId };
  },
});

export const listFamilyMedia = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const rows = await ctx.db
      .query("privateImageMedia")
      .withIndex("by_family", (query) => query.eq("familyId", args.familyId))
      .collect();

    return resolveMediaUrls(
      ctx,
      rows
      .filter((row) => !row.deletedAt)
      .map((row) => ({ ...row })),
    );
  },
});

export const getMediaUrlMap = query({
  args: {
    familyId: v.string(),
    mediaIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    if (args.mediaIds.length === 0) {
      return {} as Record<string, string>;
    }

    const rows = await ctx.db
      .query("privateImageMedia")
      .withIndex("by_family", (query) => query.eq("familyId", args.familyId))
      .collect();

    const requestedIds = new Set(args.mediaIds);
    const matchingRows = rows.filter(
      (row) => !row.deletedAt && requestedIds.has(row.id),
    );
    const resolved = await Promise.all(
      matchingRows.map(async (row) => [row.id, await ctx.storage.getUrl(row.storageId)] as const),
    );

    return Object.fromEntries(
      resolved.filter((entry): entry is readonly [string, string] => typeof entry[1] === "string"),
    );
  },
});

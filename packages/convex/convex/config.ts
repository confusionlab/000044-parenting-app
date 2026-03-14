import { createStableId } from "@repo/domain";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";

import {
  ensureDraftConfigVersion,
  getDraftConfigVersion,
  getPublishedConfigVersion,
} from "./lib/config";
import { requireFamilyMembership } from "./lib/auth";
import {
  activateNextQueuedQuest,
  assignUnlockDefinitionToQueueEntry,
  resolveQueueEntryState,
} from "./lib/quest-queue";
import { loadFamilyGraph } from "./lib/projections";

async function getVersionedDoc(
  ctx: MutationCtx,
  tableName:
    | "categories"
    | "pointTypes"
    | "actionDefinitions"
    | "ticketDefinitions"
    | "questDefinitions"
    | "questQueueEntries",
  familyId: string,
  configVersionId: string,
  id: string,
) {
  const rows = await ctx.db
    .query(tableName)
    .withIndex("by_family_version", (query) =>
      query.eq("familyId", familyId).eq("configVersionId", configVersionId),
    )
    .collect();
  return rows.find((row) => row.id === id) ?? null;
}

export const editorState = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const editable = await loadFamilyGraph(ctx, args.familyId, "editable");
    const published = await loadFamilyGraph(ctx, args.familyId, "published");
    return {
      editable,
      publishedConfigVersionId: published.configVersion.id,
    };
  },
});

export const upsertPointType = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    name: v.string(),
    icon: v.string(),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("pt");
    const existing = args.id
      ? await getVersionedDoc(
          ctx,
          "pointTypes",
          args.familyId,
          draft.id,
          args.id,
        )
      : null;
    const existingSortOrder =
      (existing as { sortOrder?: number } | null)?.sortOrder ?? 0;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        icon: args.icon,
        sortOrder: args.sortOrder ?? existingSortOrder,
      });
    } else {
      const pointTypes = await ctx.db
        .query("pointTypes")
        .withIndex("by_family_version", (query) =>
          query.eq("familyId", args.familyId).eq("configVersionId", draft.id),
        )
        .collect();
      await ctx.db.insert("pointTypes", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        name: args.name,
        icon: args.icon,
        status: "active",
        sortOrder: args.sortOrder ?? pointTypes.length,
      });
    }
    return { id };
  },
});

export const upsertCategory = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    panelType: v.union(v.literal("actions"), v.literal("tickets")),
    name: v.string(),
    parentCategoryId: v.optional(v.string()),
    sortOrder: v.number(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("cat");
    const existing = args.id
      ? await getVersionedDoc(
          ctx,
          "categories",
          args.familyId,
          draft.id,
          args.id,
        )
      : null;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        panelType: args.panelType,
        parentCategoryId: args.parentCategoryId,
        sortOrder: args.sortOrder,
      });
    } else {
      await ctx.db.insert("categories", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        panelType: args.panelType,
        name: args.name,
        parentCategoryId: args.parentCategoryId,
        sortOrder: args.sortOrder,
        status: "active",
      });
    }
    return { id };
  },
});

export const upsertActionDefinition = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    name: v.string(),
    pointTypeId: v.string(),
    pointsAwarded: v.number(),
    categoryId: v.optional(v.string()),
    rateLimitPolicyJson: v.string(),
    sortOrder: v.number(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("action");
    const existing = args.id
      ? await getVersionedDoc(
          ctx,
          "actionDefinitions",
          args.familyId,
          draft.id,
          args.id,
        )
      : null;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        pointTypeId: args.pointTypeId,
        pointsAwarded: args.pointsAwarded,
        categoryId: args.categoryId,
        rateLimitPolicyJson: args.rateLimitPolicyJson,
        sortOrder: args.sortOrder,
      });
    } else {
      await ctx.db.insert("actionDefinitions", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        name: args.name,
        pointTypeId: args.pointTypeId,
        pointsAwarded: args.pointsAwarded,
        categoryId: args.categoryId,
        rateLimitPolicyJson: args.rateLimitPolicyJson,
        status: "active",
        sortOrder: args.sortOrder,
      });
    }
    return { id };
  },
});

export const upsertTicketDefinition = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    name: v.string(),
    pointTypeId: v.string(),
    costPoints: v.number(),
    categoryId: v.optional(v.string()),
    rateLimitPolicyJson: v.string(),
    sortOrder: v.number(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("ticket");
    const existing = args.id
      ? await getVersionedDoc(
          ctx,
          "ticketDefinitions",
          args.familyId,
          draft.id,
          args.id,
        )
      : null;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        pointTypeId: args.pointTypeId,
        costPoints: args.costPoints,
        categoryId: args.categoryId,
        rateLimitPolicyJson: args.rateLimitPolicyJson,
        sortOrder: args.sortOrder,
      });
    } else {
      await ctx.db.insert("ticketDefinitions", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        name: args.name,
        pointTypeId: args.pointTypeId,
        costPoints: args.costPoints,
        categoryId: args.categoryId,
        rateLimitPolicyJson: args.rateLimitPolicyJson,
        status: "active",
        sortOrder: args.sortOrder,
      });
    }
    return { id };
  },
});

export const upsertQuestDefinition = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    name: v.string(),
    scopeType: v.union(v.literal("child"), v.literal("family_shared")),
    templateType: v.string(),
    templateParamsJson: v.string(),
    sourceType: v.union(
      v.literal("parent_created"),
      v.literal("system_generated_default"),
    ),
    preferredTheme: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("quest");
    const existing = args.id
      ? await getVersionedDoc(
          ctx,
          "questDefinitions",
          args.familyId,
          draft.id,
          args.id,
        )
      : null;
    const existingSortOrder =
      (existing as { sortOrder?: number } | null)?.sortOrder ?? 0;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        scopeType: args.scopeType,
        templateType: args.templateType,
        templateParamsJson: args.templateParamsJson,
        sourceType: args.sourceType,
        preferredTheme: args.preferredTheme,
        sortOrder: args.sortOrder ?? existingSortOrder,
      });
    } else {
      const questDefinitions = await ctx.db
        .query("questDefinitions")
        .withIndex("by_family_version", (query) =>
          query.eq("familyId", args.familyId).eq("configVersionId", draft.id),
        )
        .collect();
      await ctx.db.insert("questDefinitions", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        name: args.name,
        scopeType: args.scopeType,
        templateType: args.templateType,
        templateParamsJson: args.templateParamsJson,
        sourceType: args.sourceType,
        preferredTheme: args.preferredTheme,
        status: "active",
        sortOrder: args.sortOrder ?? questDefinitions.length,
      });
    }
    return { id };
  },
});

export const reorderConfigEntities = mutation({
  args: {
    familyId: v.string(),
    entityType: v.union(
      v.literal("pointTypes"),
      v.literal("actionDefinitions"),
      v.literal("ticketDefinitions"),
      v.literal("questDefinitions"),
    ),
    entries: v.array(
      v.object({
        id: v.string(),
        sortOrder: v.number(),
        categoryId: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);

    for (const entry of args.entries) {
      const existing = await getVersionedDoc(
        ctx,
        args.entityType,
        args.familyId,
        draft.id,
        entry.id,
      );
      if (!existing) {
        continue;
      }

      await ctx.db.patch(existing._id, {
        sortOrder: entry.sortOrder,
        ...(args.entityType === "actionDefinitions" ||
        args.entityType === "ticketDefinitions"
          ? { categoryId: entry.categoryId }
          : {}),
      });
    }

    return { ok: true };
  },
});

export const upsertQuestQueueEntry = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    questDefinitionId: v.string(),
    position: v.number(),
    state: v.union(
      v.literal("queued"),
      v.literal("active"),
      v.literal("completed"),
      v.literal("canceled"),
    ),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const id = args.id ?? createStableId("queue");
    const existing: Doc<"questQueueEntries"> | null = args.id
      ? ((await getVersionedDoc(
          ctx,
          "questQueueEntries",
          args.familyId,
          draft.id,
          args.id,
        )) as Doc<"questQueueEntries"> | null)
      : null;
    const nextState = await resolveQueueEntryState(ctx, {
      familyId: args.familyId,
      configVersionId: draft.id,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      desiredState: args.state,
      excludeQueueEntryId: existing?.id,
    });
    const assignedUnlockDefinitionId =
      existing &&
      typeof existing.assignedUnlockDefinitionId === "string" &&
      existing.ownerScopeType === args.ownerScopeType &&
      existing.ownerScopeId === args.ownerScopeId &&
      existing.questDefinitionId === args.questDefinitionId
        ? existing.assignedUnlockDefinitionId
        : await assignUnlockDefinitionToQueueEntry(ctx, {
            familyId: args.familyId,
            configVersionId: draft.id,
            ownerScopeType: args.ownerScopeType,
            ownerScopeId: args.ownerScopeId,
            questDefinitionId: args.questDefinitionId,
            excludeQueueEntryId: existing?.id,
          });
    if (existing) {
      await ctx.db.patch(existing._id, {
        ownerScopeType: args.ownerScopeType,
        ownerScopeId: args.ownerScopeId,
        questDefinitionId: args.questDefinitionId,
        assignedUnlockDefinitionId,
        position: args.position,
        activatedAt:
          nextState === "active"
            ? existing.activatedAt ?? new Date().toISOString()
            : undefined,
        state: nextState,
      });
      if (existing.state === "active" && nextState !== "active") {
        await activateNextQueuedQuest(
          ctx,
          args.familyId,
          draft.id,
          existing.ownerScopeType,
          existing.ownerScopeId,
        );
      }
    } else {
      await ctx.db.insert("questQueueEntries", {
        id,
        familyId: args.familyId,
        configVersionId: draft.id,
        ownerScopeType: args.ownerScopeType,
        ownerScopeId: args.ownerScopeId,
        questDefinitionId: args.questDefinitionId,
        assignedUnlockDefinitionId,
        position: args.position,
        activationRule: "queue_order",
        activatedAt:
          nextState === "active" ? new Date().toISOString() : undefined,
        state: nextState,
      });
    }
    return { id };
  },
});

export const saveAiProfile = mutation({
  args: {
    familyId: v.string(),
    tonePrefs: v.array(v.string()),
    communicationPrefs: v.array(v.string()),
    childContext: v.array(v.string()),
    specialDaysJson: v.string(),
    safetyStatus: v.union(v.literal("draft"), v.literal("approved")),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const existing = await ctx.db
      .query("aiProfiles")
      .withIndex("by_family_version", (query) =>
        query.eq("familyId", args.familyId).eq("configVersionId", draft.id),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        tonePrefsJson: JSON.stringify(args.tonePrefs),
        communicationPrefsJson: JSON.stringify(args.communicationPrefs),
        childContextJson: JSON.stringify(args.childContext),
        specialDaysJson: args.specialDaysJson,
        safetyStatus: args.safetyStatus,
        updatedAt: new Date().toISOString(),
      });
    } else {
      await ctx.db.insert("aiProfiles", {
        id: createStableId("ai"),
        familyId: args.familyId,
        configVersionId: draft.id,
        tonePrefsJson: JSON.stringify(args.tonePrefs),
        communicationPrefsJson: JSON.stringify(args.communicationPrefs),
        childContextJson: JSON.stringify(args.childContext),
        specialDaysJson: args.specialDaysJson,
        safetyStatus: args.safetyStatus,
        updatedAt: new Date().toISOString(),
      });
    }
  },
});

export const saveWorldProfile = mutation({
  args: {
    familyId: v.string(),
    themedPreferencesJson: v.string(),
    textInputsJson: v.string(),
    imageAssetRefsJson: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const existing = await ctx.db
      .query("worldProfiles")
      .withIndex("by_family_version", (query) =>
        query.eq("familyId", args.familyId).eq("configVersionId", draft.id),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        themedPreferencesJson: args.themedPreferencesJson,
        textInputsJson: args.textInputsJson,
        imageAssetRefsJson: args.imageAssetRefsJson,
        updatedAt: new Date().toISOString(),
      });
    } else {
      await ctx.db.insert("worldProfiles", {
        id: createStableId("world_profile"),
        familyId: args.familyId,
        configVersionId: draft.id,
        themedPreferencesJson: args.themedPreferencesJson,
        textInputsJson: args.textInputsJson,
        imageAssetRefsJson: args.imageAssetRefsJson,
        updatedAt: new Date().toISOString(),
      });
    }
  },
});

export const setWorldParameterValue = mutation({
  args: {
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    parameterKey: v.string(),
    value: v.union(v.string(), v.number(), v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const existing = await ctx.db
      .query("worldParameterValues")
      .withIndex("by_family_owner", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("ownerScopeType", args.ownerScopeType)
          .eq("ownerScopeId", args.ownerScopeId),
      )
      .collect();
    const match = existing.find(
      (row) => row.parameterKey === args.parameterKey,
    );
    if (match) {
      await ctx.db.patch(match._id, {
        value: args.value,
        updatedAt: new Date().toISOString(),
      });
      return { id: match.id };
    }
    const id = createStableId("world_parameter");
    await ctx.db.insert("worldParameterValues", {
      id,
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      parameterKey: args.parameterKey,
      value: args.value,
      updatedAt: new Date().toISOString(),
    });
    return { id };
  },
});

export const clearWorldParameterValue = mutation({
  args: {
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    parameterKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const existing = await ctx.db
      .query("worldParameterValues")
      .withIndex("by_family_owner", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("ownerScopeType", args.ownerScopeType)
          .eq("ownerScopeId", args.ownerScopeId),
      )
      .collect();
    const match = existing.find(
      (row) => row.parameterKey === args.parameterKey,
    );

    if (match) {
      await ctx.db.delete(match._id);
    }

    return { ok: true };
  },
});

export const publishDraft = mutation({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await getDraftConfigVersion(ctx, args.familyId);
    const published = await getPublishedConfigVersion(ctx, args.familyId);
    if (!draft) {
      return { configVersionId: published?.id ?? null, applied: false };
    }
    if (published) {
      const publishedDoc = await ctx.db
        .query("configVersions")
        .withIndex("by_domain_id", (query) => query.eq("id", published.id))
        .unique();
      if (publishedDoc) {
        await ctx.db.patch(publishedDoc._id, { status: "archived" });
      }
    }
    const draftDoc = await ctx.db
      .query("configVersions")
      .withIndex("by_domain_id", (query) => query.eq("id", draft.id))
      .unique();
    if (draftDoc) {
      await ctx.db.patch(draftDoc._id, {
        status: "published",
        publishedAt: new Date().toISOString(),
      });
    }
    const family = await ctx.db
      .query("families")
      .withIndex("by_domain_id", (query) => query.eq("id", args.familyId))
      .unique();
    if (family) {
      await ctx.db.patch(family._id, {
        activeConfigVersionId: draft.id,
      });
    }
    return { configVersionId: draft.id, applied: true };
  },
});

export const archiveConfigEntity = mutation({
  args: {
    familyId: v.string(),
    entityType: v.union(
      v.literal("categories"),
      v.literal("pointTypes"),
      v.literal("actionDefinitions"),
      v.literal("ticketDefinitions"),
      v.literal("questDefinitions"),
    ),
    id: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const existing = await getVersionedDoc(
      ctx,
      args.entityType,
      args.familyId,
      draft.id,
      args.id,
    );
    if (!existing) {
      throw new Error("Entity not found in draft config.");
    }
    await ctx.db.patch(existing._id, {
      status: "archived",
    });
    return { ok: true };
  },
});

export const setConfigEntityStatus = mutation({
  args: {
    familyId: v.string(),
    entityType: v.union(
      v.literal("categories"),
      v.literal("pointTypes"),
      v.literal("actionDefinitions"),
      v.literal("ticketDefinitions"),
      v.literal("questDefinitions"),
    ),
    id: v.string(),
    status: v.union(v.literal("active"), v.literal("archived")),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const draft = await ensureDraftConfigVersion(ctx, args.familyId);
    const existing = await getVersionedDoc(
      ctx,
      args.entityType,
      args.familyId,
      draft.id,
      args.id,
    );
    if (!existing) {
      throw new Error("Entity not found in draft config.");
    }
    await ctx.db.patch(existing._id, {
      status: args.status,
    });
    return { ok: true };
  },
});

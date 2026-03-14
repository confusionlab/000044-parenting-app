import { createStableId } from "@repo/domain";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";

import {
  ensureDraftConfigVersion,
  getDraftConfigVersion,
  getPublishedConfigVersion,
} from "./lib/config";
import { requireFamilyMembership } from "./lib/auth";
import {
  activateNextQueuedQuest,
  resolveQuestState,
  selectAssignedUnlockDefinitionId,
} from "./lib/quest_queue";
import { loadFamilyGraph } from "./lib/projections";

async function getVersionedDoc(
  ctx: MutationCtx,
  tableName:
    | "categories"
    | "pointTypes"
    | "actionDefinitions"
    | "ticketDefinitions",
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

async function getQuestDoc(
  ctx: MutationCtx,
  params: {
    familyId: string;
    id: string;
  },
) {
  return ctx.db
    .query("quests")
    .withIndex("by_family_id", (query) =>
      query.eq("familyId", params.familyId).eq("id", params.id),
    )
    .unique();
}

async function resolveQuestOwner(
  ctx: MutationCtx,
  params: {
    familyId: string;
    ownerScopeType: "child" | "family_shared";
    ownerScopeId?: string;
  },
) {
  if (params.ownerScopeType === "family_shared") {
    return params.familyId;
  }
  if (!params.ownerScopeId) {
    throw new Error("Child quests require a child owner.");
  }
  const ownerScopeId = params.ownerScopeId;
  const child = await ctx.db
    .query("children")
    .withIndex("by_domain_id", (query) => query.eq("id", ownerScopeId))
    .unique();
  if (!child || child.familyId !== params.familyId) {
    throw new Error("Child not found.");
  }
  return child.id;
}

async function getNextQuestPosition(
  ctx: MutationCtx,
  familyId: string,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
) {
  const quests = await ctx.db
    .query("quests")
    .withIndex("by_family_owner", (query) =>
      query
        .eq("familyId", familyId)
        .eq("ownerScopeType", ownerScopeType)
        .eq("ownerScopeId", ownerScopeId),
    )
    .collect();
  return quests.reduce(
    (maxPosition, quest) => Math.max(maxPosition, quest.position),
    -1,
  ) + 1;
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

export const upsertQuest = mutation({
  args: {
    familyId: v.string(),
    id: v.optional(v.string()),
    name: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.optional(v.string()),
    templateType: v.string(),
    templateParamsJson: v.string(),
    sourceType: v.union(
      v.literal("parent_created"),
      v.literal("system_generated_default"),
    ),
    preferredTheme: v.optional(v.string()),
    position: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const id = args.id ?? createStableId("quest");
    const ownerScopeId = await resolveQuestOwner(ctx, {
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
    });
    const existing = args.id
      ? await getQuestDoc(ctx, {
          familyId: args.familyId,
          id: args.id,
        })
      : null;
    const ownerChanged =
      !!existing &&
      (existing.ownerScopeType !== args.ownerScopeType ||
        existing.ownerScopeId !== ownerScopeId);
    const nextState = await resolveQuestState(ctx, {
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId,
      desiredState: existing?.state ?? "active",
      excludeQuestId: existing?.id,
    });
    const assignedUnlockDefinitionId =
      existing &&
      existing.ownerScopeType === args.ownerScopeType &&
      existing.ownerScopeId === ownerScopeId
        ? existing.assignedUnlockDefinitionId
        : await selectAssignedUnlockDefinitionId(ctx, {
            familyId: args.familyId,
            quest: {
              id,
              ownerScopeType: args.ownerScopeType,
              ownerScopeId,
              preferredTheme: args.preferredTheme ?? null,
            },
            excludeQuestId: existing?.id,
          });

    if (existing) {
      const nextPosition = ownerChanged
        ? await getNextQuestPosition(
            ctx,
            args.familyId,
            args.ownerScopeType,
            ownerScopeId,
          )
        : (args.position ?? existing.position);
      await ctx.db.patch(existing._id, {
        name: args.name,
        ownerScopeType: args.ownerScopeType,
        ownerScopeId,
        templateType: args.templateType,
        templateParamsJson: args.templateParamsJson,
        sourceType: args.sourceType,
        preferredTheme: args.preferredTheme,
        assignedUnlockDefinitionId,
        position: nextPosition,
        activatedAt:
          nextState === "active"
            ? existing.activatedAt ?? new Date().toISOString()
            : undefined,
        state: nextState,
      });
      if (
        existing.state === "active" &&
        (nextState !== "active" ||
          existing.ownerScopeType !== args.ownerScopeType ||
          existing.ownerScopeId !== ownerScopeId)
      ) {
        await activateNextQueuedQuest(
          ctx,
          args.familyId,
          existing.ownerScopeType,
          existing.ownerScopeId,
        );
      }
    } else {
      const createdAt = new Date().toISOString();
      const position =
        args.position ??
        (await getNextQuestPosition(
          ctx,
          args.familyId,
          args.ownerScopeType,
          ownerScopeId,
        ));
      await ctx.db.insert("quests", {
        id,
        familyId: args.familyId,
        ownerScopeType: args.ownerScopeType,
        ownerScopeId,
        name: args.name,
        templateType: args.templateType,
        templateParamsJson: args.templateParamsJson,
        sourceType: args.sourceType,
        preferredTheme: args.preferredTheme,
        assignedUnlockDefinitionId,
        position,
        createdAt,
        activatedAt: nextState === "active" ? createdAt : undefined,
        state: nextState,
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

export const reorderQuests = mutation({
  args: {
    familyId: v.string(),
    entries: v.array(
      v.object({
        id: v.string(),
        position: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const storedQuests = await ctx.db
      .query("quests")
      .withIndex("by_family", (query) => query.eq("familyId", args.familyId))
      .collect();
    const openQuests = storedQuests.filter(
      (quest) => quest.state === "active" || quest.state === "queued",
    );
    const openQuestById = new Map(openQuests.map((quest) => [quest.id, quest]));
    const nextPositionByOwner = new Map<string, number>();
    const orderedQuestIds = new Set<string>();

    const assignNextPosition = async (quest: (typeof openQuests)[number]) => {
      const ownerKey = `${quest.ownerScopeType}:${quest.ownerScopeId}`;
      const nextPosition = nextPositionByOwner.get(ownerKey) ?? 0;
      nextPositionByOwner.set(ownerKey, nextPosition + 1);
      if (quest.position !== nextPosition) {
        await ctx.db.patch(quest._id, {
          position: nextPosition,
        });
      }
    };

    for (const entry of args.entries) {
      const quest = openQuestById.get(entry.id);
      if (!quest) {
        continue;
      }
      orderedQuestIds.add(entry.id);
      await assignNextPosition(quest);
    }

    const remainingQuests = openQuests
      .filter((quest) => !orderedQuestIds.has(quest.id))
      .sort((left, right) => {
        if (left.ownerScopeType !== right.ownerScopeType) {
          return left.ownerScopeType.localeCompare(right.ownerScopeType);
        }
        if (left.ownerScopeId !== right.ownerScopeId) {
          return left.ownerScopeId.localeCompare(right.ownerScopeId);
        }
        if (left.position !== right.position) {
          return left.position - right.position;
        }
        return left.id.localeCompare(right.id);
      });

    for (const quest of remainingQuests) {
      await assignNextPosition(quest);
    }
    return { ok: true };
  },
});

export const cancelQuest = mutation({
  args: {
    familyId: v.string(),
    questId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const quest = await getQuestDoc(ctx, {
      familyId: args.familyId,
      id: args.questId,
    });
    if (!quest) {
      throw new Error("Quest not found.");
    }
    if (quest.state === "completed" || quest.state === "canceled") {
      return { ok: true };
    }

    await ctx.db.patch(quest._id, {
      state: "canceled",
    });
    if (quest.state === "active") {
      await activateNextQueuedQuest(
        ctx,
        args.familyId,
        quest.ownerScopeType,
        quest.ownerScopeId,
      );
    }
    return { ok: true };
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

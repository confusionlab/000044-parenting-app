import { createInviteCode, createStableId } from "@repo/domain";
import { getCharacterDefinition } from "@repo/game-world-content";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";

import { getDraftConfigVersion, getPublishedConfigVersion } from "./lib/config";
import {
  assignUnlockDefinitionToQueueEntry,
  resolveQueueEntryState,
} from "./lib/quest-queue";
import { requireFamilyMembership, requireMembership } from "./lib/auth";
import { asChild, asFamily } from "./lib/serializers";
import { hashPin } from "./lib/security";

async function seedDefaults(
  ctx: MutationCtx,
  params: {
    familyId: string;
    configVersionId: string;
    childIds: string[];
  },
) {
  const pointTypeKindness = createStableId("pt");
  const pointTypeAdventure = createStableId("pt");
  const actionsCategory = createStableId("cat");
  const ticketsCategory = createStableId("cat");
  const brushTeethAction = createStableId("action");
  const readingAction = createStableId("action");
  const helpCookAction = createStableId("action");
  const dessertTicket = createStableId("ticket");
  const movieTicket = createStableId("ticket");
  const personalQuest = createStableId("quest");
  const familyQuest = createStableId("quest");

  await ctx.db.insert("categories", {
    id: actionsCategory,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    panelType: "actions",
    name: "Daily wins",
    sortOrder: 0,
    status: "active",
  });
  await ctx.db.insert("categories", {
    id: ticketsCategory,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    panelType: "tickets",
    name: "Treats",
    sortOrder: 0,
    status: "active",
  });
  await ctx.db.insert("pointTypes", {
    id: pointTypeKindness,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Kindness",
    icon: "heart",
    status: "active",
    sortOrder: 0,
  });
  await ctx.db.insert("pointTypes", {
    id: pointTypeAdventure,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Adventure",
    icon: "spark",
    status: "active",
    sortOrder: 1,
  });
  await ctx.db.insert("actionDefinitions", {
    id: brushTeethAction,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Brush teeth",
    pointTypeId: pointTypeKindness,
    pointsAwarded: 10,
    categoryId: actionsCategory,
    rateLimitPolicyJson: JSON.stringify({ type: "once_per_day" }),
    status: "active",
    sortOrder: 0,
  });
  await ctx.db.insert("actionDefinitions", {
    id: readingAction,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Read a book",
    pointTypeId: pointTypeAdventure,
    pointsAwarded: 15,
    categoryId: actionsCategory,
    rateLimitPolicyJson: JSON.stringify({ type: "none" }),
    status: "active",
    sortOrder: 1,
  });
  await ctx.db.insert("actionDefinitions", {
    id: helpCookAction,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Help cook",
    pointTypeId: pointTypeAdventure,
    pointsAwarded: 20,
    categoryId: actionsCategory,
    rateLimitPolicyJson: JSON.stringify({ type: "none" }),
    status: "active",
    sortOrder: 2,
  });
  await ctx.db.insert("ticketDefinitions", {
    id: dessertTicket,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Dessert ticket",
    pointTypeId: pointTypeKindness,
    costPoints: 40,
    categoryId: ticketsCategory,
    rateLimitPolicyJson: JSON.stringify({ type: "once_per_day" }),
    status: "active",
    sortOrder: 0,
  });
  await ctx.db.insert("ticketDefinitions", {
    id: movieTicket,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Pick movie night",
    pointTypeId: pointTypeAdventure,
    costPoints: 90,
    categoryId: ticketsCategory,
    rateLimitPolicyJson: JSON.stringify({ type: "once_per_week" }),
    status: "active",
    sortOrder: 1,
  });
  await ctx.db.insert("questDefinitions", {
    id: personalQuest,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Brush teeth twice",
    scopeType: "child",
    templateType: "action_count",
    templateParamsJson: JSON.stringify({
      actionDefinitionId: brushTeethAction,
      pointTypeId: null,
      targetCount: 2,
      durationDays: null,
      startAt: null,
      endAt: null,
      retroactive: false,
    }),
    sourceType: "system_generated_default",
    preferredTheme: "home",
    status: "active",
    sortOrder: 0,
  });
  await ctx.db.insert("questDefinitions", {
    id: familyQuest,
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    name: "Cook together three times",
    scopeType: "family_shared",
    templateType: "co_action_count",
    templateParamsJson: JSON.stringify({
      actionDefinitionId: helpCookAction,
      pointTypeId: null,
      targetCount: 3,
      durationDays: null,
      startAt: null,
      endAt: null,
      retroactive: false,
    }),
    sourceType: "system_generated_default",
    preferredTheme: "garden",
    status: "active",
    sortOrder: 1,
  });
  for (const [index, childId] of params.childIds.entries()) {
    const childState = await resolveQueueEntryState(ctx, {
      familyId: params.familyId,
      configVersionId: params.configVersionId,
      ownerScopeType: "child",
      ownerScopeId: childId,
      desiredState: "active",
    });
    const childAssignedUnlockDefinitionId =
      await assignUnlockDefinitionToQueueEntry(ctx, {
        familyId: params.familyId,
        configVersionId: params.configVersionId,
        ownerScopeType: "child",
        ownerScopeId: childId,
        questDefinitionId: personalQuest,
      });
    await ctx.db.insert("questQueueEntries", {
      id: createStableId("queue"),
      familyId: params.familyId,
      configVersionId: params.configVersionId,
      ownerScopeType: "child",
      ownerScopeId: childId,
      questDefinitionId: personalQuest,
      assignedUnlockDefinitionId: childAssignedUnlockDefinitionId,
      position: index,
      activationRule: "queue_order",
      activatedAt:
        childState === "active" ? new Date().toISOString() : undefined,
      state: childState,
    });
  }
  const familyState = await resolveQueueEntryState(ctx, {
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    ownerScopeType: "family_shared",
    ownerScopeId: params.familyId,
    desiredState: "active",
  });
  const familyAssignedUnlockDefinitionId =
    await assignUnlockDefinitionToQueueEntry(ctx, {
      familyId: params.familyId,
      configVersionId: params.configVersionId,
      ownerScopeType: "family_shared",
      ownerScopeId: params.familyId,
      questDefinitionId: familyQuest,
    });
  await ctx.db.insert("questQueueEntries", {
    id: createStableId("queue"),
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    ownerScopeType: "family_shared",
    ownerScopeId: params.familyId,
    questDefinitionId: familyQuest,
    assignedUnlockDefinitionId: familyAssignedUnlockDefinitionId,
    position: 0,
    activationRule: "queue_order",
    activatedAt:
      familyState === "active" ? new Date().toISOString() : undefined,
    state: familyState,
  });
  await ctx.db.insert("aiProfiles", {
    id: createStableId("ai"),
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    tonePrefsJson: JSON.stringify(["funny", "warm"]),
    communicationPrefsJson: JSON.stringify(["short", "celebratory"]),
    childContextJson: JSON.stringify([]),
    specialDaysJson: JSON.stringify([]),
    safetyStatus: "approved",
    updatedAt: new Date().toISOString(),
  });
  await ctx.db.insert("worldProfiles", {
    id: createStableId("world_profile"),
    familyId: params.familyId,
    configVersionId: params.configVersionId,
    themedPreferencesJson: JSON.stringify([{ theme: "garden", value: "mint" }]),
    textInputsJson: JSON.stringify([{ key: "board_title", value: "Today's Stars" }]),
    imageAssetRefsJson: JSON.stringify([]),
    updatedAt: new Date().toISOString(),
  });
}

async function insertChild(
  ctx: MutationCtx,
  familyId: string,
  name: string,
  sortOrder: number,
) {
  const palette = [
    ["#7CC6FE", "🌙"],
    ["#FFB38A", "🌞"],
    ["#9EE3D5", "🪴"],
    ["#FFC857", "⭐"],
  ];
  const [colorHex, avatarEmoji] = palette[sortOrder % palette.length] ?? ["#7CC6FE", "🌙"];
  const childId = createStableId("child");
  await ctx.db.insert("children", {
    id: childId,
    familyId,
    name,
    colorHex,
    avatarEmoji,
    selectedCharacterId: "spark",
    createdAt: new Date().toISOString(),
    sortOrder,
  });
  return childId;
}

async function loadViewerStateFamilyBasics(
  ctx: QueryCtx,
  familyId: string,
) {
  const familyDoc = await ctx.db
    .query("families")
    .withIndex("by_domain_id", (query) => query.eq("id", familyId))
    .unique();
  if (!familyDoc) {
    throw new Error("Family not found.");
  }

  const childrenDocs = await ctx.db
    .query("children")
    .withIndex("by_family", (query) => query.eq("familyId", familyId))
    .collect();
  const hasDraftConfig = Boolean(await getDraftConfigVersion(ctx, familyId));

  return {
    family: asFamily(familyDoc),
    children: childrenDocs
      .map((doc) => asChild(doc))
      .sort((left, right) => left.sortOrder - right.sortOrder),
    hasDraftConfig,
  };
}

export const viewerState = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return {
        authenticated: false,
        membership: null,
        family: null,
      };
    }
    const membership = await ctx.db
      .query("memberships")
      .withIndex("by_identity", (query) => query.eq("identityToken", identity.tokenIdentifier))
      .first();
    if (!membership) {
      return {
        authenticated: true,
        membership: null,
        family: null,
      };
    }
    const familyState = await loadViewerStateFamilyBasics(ctx, membership.familyId);
    return {
      authenticated: true,
      membership,
      family: familyState.family,
      children: familyState.children,
      hasDraftConfig: familyState.hasDraftConfig,
    };
  },
});

export const bootstrapFamily = mutation({
  args: {
    familyName: v.string(),
    timezone: v.string(),
    pin: v.string(),
    ownerDisplayName: v.string(),
    initialChildren: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMembership(ctx).catch(async () => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) {
        throw new Error("Authentication required.");
      }
      return { identity, membership: null };
    });
    const existingMembership = await ctx.db
      .query("memberships")
      .withIndex("by_identity", (query) => query.eq("identityToken", identity.tokenIdentifier))
      .first();
    if (existingMembership) {
      throw new Error("This account already belongs to a family.");
    }

    const familyId = createStableId("family");
    const configVersionId = createStableId("cfg");
    const childIds: string[] = [];
    for (const [index, childName] of args.initialChildren.entries()) {
      childIds.push(await insertChild(ctx, familyId, childName, index));
    }

    await ctx.db.insert("families", {
      id: familyId,
      name: args.familyName,
      timezone: args.timezone,
      activeConfigVersionId: configVersionId,
      parentPinHash: await hashPin(args.pin),
      createdAt: new Date().toISOString(),
    });
    const membershipId = createStableId("membership");
    await ctx.db.insert("memberships", {
      id: membershipId,
      familyId,
      identityToken: identity.tokenIdentifier,
      email: identity.email ?? identity.tokenIdentifier,
      displayName: args.ownerDisplayName,
      role: "owner",
      joinedAt: new Date().toISOString(),
    });
    await ctx.db.insert("configVersions", {
      id: configVersionId,
      familyId,
      label: "Published",
      status: "published",
      createdAt: new Date().toISOString(),
      publishedAt: new Date().toISOString(),
    });

    await seedDefaults(ctx, {
      familyId,
      configVersionId,
      childIds,
    });

    return { familyId };
  },
});

export const addChild = mutation({
  args: {
    familyId: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const siblings = await ctx.db
      .query("children")
      .withIndex("by_family", (query) => query.eq("familyId", args.familyId))
      .collect();
    const childId = await insertChild(ctx, args.familyId, args.name, siblings.length);

    const published = await getPublishedConfigVersion(ctx, args.familyId);
    const draft = await getDraftConfigVersion(ctx, args.familyId);
    const versions = [published, draft].filter(Boolean);
    for (const version of versions) {
      const quest = await ctx.db
        .query("questDefinitions")
        .withIndex("by_family_version", (query) =>
          query.eq("familyId", args.familyId).eq("configVersionId", version!.id),
        )
        .first();
      if (quest) {
        const queueState = await resolveQueueEntryState(ctx, {
          familyId: args.familyId,
          configVersionId: version!.id,
          ownerScopeType: "child",
          ownerScopeId: childId,
          desiredState: "active",
        });
        const assignedUnlockDefinitionId =
          await assignUnlockDefinitionToQueueEntry(ctx, {
            familyId: args.familyId,
            configVersionId: version!.id,
            ownerScopeType: "child",
            ownerScopeId: childId,
            questDefinitionId: quest.id,
          });
        await ctx.db.insert("questQueueEntries", {
          id: createStableId("queue"),
          familyId: args.familyId,
          configVersionId: version!.id,
          ownerScopeType: "child",
          ownerScopeId: childId,
          questDefinitionId: quest.id,
          assignedUnlockDefinitionId,
          position: siblings.length,
          activationRule: "queue_order",
          activatedAt:
            queueState === "active" ? new Date().toISOString() : undefined,
          state: queueState,
        });
      }
    }

    return { childId };
  },
});

export const setChildCharacter = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    selectedCharacterId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const child = await ctx.db
      .query("children")
      .withIndex("by_domain_id", (query) => query.eq("id", args.childId))
      .unique();
    if (!child || child.familyId !== args.familyId) {
      throw new Error("Child not found.");
    }
    if (!getCharacterDefinition(args.selectedCharacterId)) {
      throw new Error("Character not found.");
    }

    await ctx.db.patch(child._id, {
      selectedCharacterId: args.selectedCharacterId,
    });

    return {
      childId: args.childId,
      selectedCharacterId: args.selectedCharacterId,
    };
  },
});

export const verifyParentPin = mutation({
  args: {
    familyId: v.string(),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const family = await ctx.db.query("families").withIndex("by_domain_id", (query) => query.eq("id", args.familyId)).unique();
    if (!family) {
      throw new Error("Family not found.");
    }
    return family.parentPinHash === (await hashPin(args.pin));
  },
});

export const createInvite = mutation({
  args: {
    familyId: v.string(),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const inviteCode = createInviteCode();
    await ctx.db.insert("invites", {
      id: createStableId("invite"),
      familyId: args.familyId,
      inviteCode,
      email: args.email,
      role: "parent",
      createdByMembershipId: membership.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    });
    return { inviteCode };
  },
});

export const acceptInvite = mutation({
  args: {
    inviteCode: v.string(),
    displayName: v.string(),
  },
  handler: async (ctx, args) => {
    const { identity } = await requireMembership(ctx).catch(async () => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) {
        throw new Error("Authentication required.");
      }
      return { identity, membership: null };
    });
    const invite = await ctx.db.query("invites").withIndex("by_code", (query) => query.eq("inviteCode", args.inviteCode)).unique();
    if (!invite) {
      throw new Error("Invite not found.");
    }
    if (invite.acceptedAt) {
      throw new Error("Invite already used.");
    }
    await ctx.db.insert("memberships", {
      id: createStableId("membership"),
      familyId: invite.familyId,
      identityToken: identity.tokenIdentifier,
      email: identity.email ?? identity.tokenIdentifier,
      displayName: args.displayName,
      role: "parent",
      joinedAt: new Date().toISOString(),
    });
    await ctx.db.patch(invite._id, {
      acceptedAt: new Date().toISOString(),
    });
    return { familyId: invite.familyId };
  },
});

export const members = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const [memberships, children, invites] = await Promise.all([
      ctx.db.query("memberships").withIndex("by_family", (query) => query.eq("familyId", args.familyId)).collect(),
      ctx.db.query("children").withIndex("by_family", (query) => query.eq("familyId", args.familyId)).collect(),
      ctx.db.query("invites").withIndex("by_family", (query) => query.eq("familyId", args.familyId)).collect(),
    ]);
    return { memberships, children, invites };
  },
});

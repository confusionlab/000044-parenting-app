import { createStableId } from "@repo/domain";
import {
  buildChildBootstrap,
  buildChildSnapshot,
  contentReleaseSchema,
  type JsonValue,
  normalizeBalances,
  parameterMutationValueSchema,
  sortPointTypes,
} from "@repo/kids-contracts";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership, requireMembership } from "./lib/auth";
import { insertDomainEvent, resolveTicket } from "./lib/events";
import { buildKidHomeView } from "./lib/projections";
import { buildDashboardView, loadFamilyGraph } from "./lib/projections";
import { parseJsonSafely } from "./lib/security";

const contentPlatformValidator = v.union(v.literal("ios"));
const contentChannelValidator = v.union(
  v.literal("development"),
  v.literal("staging"),
  v.literal("production"),
);

async function resolvePublishedContentRelease(
  ctx: QueryCtx | MutationCtx,
  platform: "ios",
  channel: "development" | "staging" | "production",
) {
  const docs = await ctx.db
    .query("contentReleases")
    .withIndex("by_platform_channel_status", (q) =>
      q.eq("platform", platform).eq("channel", channel).eq("status", "published"),
    )
    .collect();

  const latest = docs
    .sort((left, right) => {
      const leftPublishedAt = left.publishedAt ?? "";
      const rightPublishedAt = right.publishedAt ?? "";
      if (leftPublishedAt !== rightPublishedAt) {
        return rightPublishedAt.localeCompare(leftPublishedAt);
      }
      return right.version.localeCompare(left.version);
    })[0];

  if (!latest) {
    return null;
  }

  return contentReleaseSchema.parse({
    id: latest.id,
    platform: latest.platform,
    channel: latest.channel,
    version: latest.version,
    unityVersion: latest.unityVersion,
    catalogUrl: latest.catalogUrl,
    hashUrl: latest.hashUrl,
    baseUrl: latest.baseUrl,
    status: latest.status,
    createdAt: latest.createdAt,
    publishedAt: latest.publishedAt ?? null,
  });
}

export const bootstrap = query({
  args: {
    familyId: v.string(),
    childId: v.string(),
    platform: contentPlatformValidator,
    channel: contentChannelValidator,
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const home = await buildKidHomeView(ctx, args.familyId, args.childId);
    const generatedAt = new Date().toISOString();
    const contentRelease = await resolvePublishedContentRelease(
      ctx,
      args.platform,
      args.channel,
    );

    return buildChildBootstrap({
      launchContext: {
        familyId: args.familyId,
        childId: args.childId,
        platform: args.platform,
        channel: args.channel,
        launchedAt: generatedAt,
      },
      snapshot: buildChildSnapshot({
        family: {
          id: home.family.id,
          name: home.family.name,
          timezone: home.family.timezone,
          activeConfigVersionId: home.family.activeConfigVersionId,
          createdAt: home.family.createdAt,
        },
        child: home.child,
        pointTypes: [...sortPointTypes(home.pointTypes)],
        balances: normalizeBalances(home.balances),
        todayPointsSummary: home.todayPointsSummary,
        unlockedIds: home.unlockedIds,
        sharedUnlockedIds: home.sharedUnlockedIds,
        recentActivity: home.recentActivity,
        activeQuests: home.activeQuests,
        plannedQuests: home.plannedQuests,
        completedQuests: home.completedQuests,
        canceledQuests: home.canceledQuests,
        availableActions: home.availableActions,
        ticketCatalog: home.ticketCatalog,
        worldStates: home.worldStates,
        worldParameterValues: home.worldParameterValues,
        aiProfile: home.aiProfile,
        contentRelease,
        generatedAt,
      }),
    });
  },
});

export const recordLaunch = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);

    const now = new Date().toISOString();
    await ctx.db.insert("events", {
      eventId: createStableId("evt"),
      familyId: args.familyId,
      kind: "child_app_opened",
      occurredAt: now,
      childId: args.childId,
      ownerScopeType: "child",
      ownerScopeId: args.childId,
      payload: {
        platform: "ios",
      },
    });

    return {
      ok: true,
      occurredAt: now,
    };
  },
});

export const saveWorldState = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    worldId: v.string(),
    contentRevision: v.string(),
    stateJson: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);

    if (args.ownerScopeType === "family_shared" && args.ownerScopeId !== args.familyId) {
      throw new Error("Family-shared world state must use the current family id.");
    }

    if (args.ownerScopeType === "child" && args.ownerScopeId !== args.childId) {
      throw new Error("Child world state must use the active child id.");
    }

    const child = await ctx.db
      .query("children")
      .withIndex("by_domain_id", (query) => query.eq("id", args.childId))
      .unique();

    if (!child || child.familyId !== args.familyId) {
      throw new Error("Child not found for this family.");
    }

    const parsed = parseJsonSafely<Record<string, JsonValue>>(args.stateJson, {});
    const sanitizedStateJson = JSON.stringify(parsed);
    const now = new Date().toISOString();
    const existing = await ctx.db
      .query("worldStates")
      .withIndex("by_family_owner_world", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("ownerScopeType", args.ownerScopeType)
          .eq("ownerScopeId", args.ownerScopeId)
          .eq("worldId", args.worldId),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        contentRevision: args.contentRevision,
        stateJson: sanitizedStateJson,
        updatedAt: now,
      });

      return {
        ok: true,
        worldStateId: existing.id,
        updatedAt: now,
      };
    }

    const worldStateId = createStableId("world_state");
    await ctx.db.insert("worldStates", {
      id: worldStateId,
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      worldId: args.worldId,
      contentRevision: args.contentRevision,
      stateJson: sanitizedStateJson,
      createdAt: now,
      updatedAt: now,
    });

    return {
      ok: true,
      worldStateId,
      updatedAt: now,
    };
  },
});

export const setWorldParameter = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    parameterKey: v.string(),
    value: v.union(v.string(), v.number(), v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    parameterMutationValueSchema.parse(args.value);

    if (args.ownerScopeType === "family_shared" && args.ownerScopeId !== args.familyId) {
      throw new Error("Family-shared parameters must use the current family id.");
    }

    if (args.ownerScopeType === "child" && args.ownerScopeId !== args.childId) {
      throw new Error("Child parameters must use the active child id.");
    }

    const now = new Date().toISOString();
    const existing = await ctx.db
      .query("worldParameterValues")
      .withIndex("by_family_owner", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("ownerScopeType", args.ownerScopeType)
          .eq("ownerScopeId", args.ownerScopeId),
      )
      .collect();

    const match = existing.find((entry) => entry.parameterKey === args.parameterKey);

    if (match) {
      await ctx.db.patch(match._id, {
        value: args.value,
        updatedAt: now,
      });

      return {
        ok: true,
        parameterId: match.id,
        updatedAt: now,
      };
    }

    const parameterId = createStableId("param");
    await ctx.db.insert("worldParameterValues", {
      id: parameterId,
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      parameterKey: args.parameterKey,
      value: args.value,
      updatedAt: now,
    });

    return {
      ok: true,
      parameterId,
      updatedAt: now,
    };
  },
});

export const requestTicket = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    ticketDefinitionId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const ticket = resolveTicket(dashboard.ticketDefinitions, args.ticketDefinitionId);
    const balance =
      dashboard.projection.balancesByChild[args.childId]?.[ticket.pointTypeId] ?? 0;
    const availability =
      dashboard.projection.ticketAvailabilityByChild[args.childId]?.[ticket.id];

    if (balance < ticket.costPoints) {
      throw new Error("Not enough points.");
    }

    if (availability && !availability.allowed) {
      throw new Error("This ticket is currently rate limited.");
    }

    await insertDomainEvent(ctx, {
      kind: "ticket_purchase_requested",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: new Date().toISOString(),
      snapshot: {
        ticketDefinitionId: ticket.id,
        ticketName: ticket.name,
        pointTypeId: ticket.pointTypeId,
        pointTypeName:
          dashboard.pointTypes.find((item) => item.id === ticket.pointTypeId)?.name ??
          "Points",
        costPoints: ticket.costPoints,
      },
    });

    return { ok: true };
  },
});

export const requestActionCredit = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    actionDefinitionId: v.string(),
    noteText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const graph = await loadFamilyGraph(ctx, args.familyId, "published");
    const action = graph.actionDefinitions.find(
      (item) => item.id === args.actionDefinitionId,
    );

    if (!action) {
      throw new Error("Action not found.");
    }

    await insertDomainEvent(ctx, {
      kind: "action_request_submitted",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: new Date().toISOString(),
      actionDefinitionId: action.id,
      actionName: action.name,
      noteText: args.noteText ?? null,
    });

    return { ok: true };
  },
});

export const publishContentRelease = mutation({
  args: {
    platform: contentPlatformValidator,
    channel: contentChannelValidator,
    version: v.string(),
    unityVersion: v.string(),
    catalogUrl: v.string(),
    hashUrl: v.string(),
    baseUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const { membership } = await requireMembership(ctx);
    const now = new Date().toISOString();

    const currentPublished = await ctx.db
      .query("contentReleases")
      .withIndex("by_platform_channel_status", (q) =>
        q
          .eq("platform", args.platform)
          .eq("channel", args.channel)
          .eq("status", "published"),
      )
      .collect();

    await Promise.all(
      currentPublished.map((entry) =>
        ctx.db.patch(entry._id, {
          status: "archived",
        }),
      ),
    );

    const releaseId = createStableId("release");
    await ctx.db.insert("contentReleases", {
      id: releaseId,
      platform: args.platform,
      channel: args.channel,
      version: args.version,
      unityVersion: args.unityVersion,
      catalogUrl: args.catalogUrl,
      hashUrl: args.hashUrl,
      baseUrl: args.baseUrl,
      status: "published",
      createdAt: now,
      publishedAt: now,
    });

    await ctx.db.insert("events", {
      eventId: createStableId("evt"),
      familyId: membership.familyId,
      kind: "content_release_published",
      occurredAt: now,
      payload: {
        releaseId,
        platform: args.platform,
        channel: args.channel,
        version: args.version,
      },
    });

    return {
      ok: true,
      releaseId,
      publishedAt: now,
    };
  },
});

import { createStableId, getLocalDateKey } from "@repo/domain";
import {
  buildChildBootstrap,
  buildChildSnapshot,
  contentReleaseSchema,
  normalizeBalances,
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
import { asChild, asFamily } from "./lib/serializers";

const contentPlatformValidator = v.union(v.literal("ios"));
const contentChannelValidator = v.union(
  v.literal("development"),
  v.literal("staging"),
  v.literal("production"),
);

export const selector = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return {
        authenticated: false,
        family: null,
        children: [],
      };
    }

    const membership = await ctx.db
      .query("memberships")
      .withIndex("by_identity", (query) =>
        query.eq("identityToken", identity.tokenIdentifier),
      )
      .first();

    if (!membership) {
      return {
        authenticated: true,
        family: null,
        children: [],
      };
    }

    const familyDoc = await ctx.db
      .query("families")
      .withIndex("by_domain_id", (query) => query.eq("id", membership.familyId))
      .unique();

    if (!familyDoc) {
      throw new Error("Family not found.");
    }

    const childrenDocs = await ctx.db
      .query("children")
      .withIndex("by_family", (query) => query.eq("familyId", membership.familyId))
      .collect();

    return {
      authenticated: true,
      family: asFamily(familyDoc),
      children: childrenDocs
        .map((doc) => asChild(doc))
        .sort((left, right) => left.sortOrder - right.sortOrder),
    };
  },
});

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
    const familyDoc = await ctx.db
      .query("families")
      .withIndex("by_domain_id", (query) => query.eq("id", args.familyId))
      .unique();

    if (!familyDoc) {
      throw new Error("Family not found.");
    }

    const localDate = getLocalDateKey(now, familyDoc.timezone);
    const existingSessionEvents = (
      await ctx.db
        .query("events")
        .withIndex("by_family_child", (query) =>
          query.eq("familyId", args.familyId).eq("childId", args.childId),
        )
        .collect()
    ).filter(
      (doc) => doc.kind === "kid_session_opened" && doc.localDate === localDate,
    );

    await insertDomainEvent(ctx, {
      kind: "kid_session_opened",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: now,
      localDate,
      sessionSequence: existingSessionEvents.length + 1,
    });

    return {
      ok: true,
      occurredAt: now,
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

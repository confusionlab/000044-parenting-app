import { buildFamilyProjection } from "@repo/domain";
import { getCompiledMaps, getCompiledWorld, unlockDefinitions } from "@repo/game-world-content";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import {
  asActionDefinition,
  asAiProfile,
  asCategory,
  asChild,
  asEvent,
  asFamily,
  asPointType,
  asQuestDefinition,
  asQuestQueueEntry,
  asTicketDefinition,
  asWorldProfile,
  asWorldSlotValue,
} from "./serializers";
import { getDraftConfigVersion, getPublishedConfigVersion } from "./config";

async function collectConfigRows<T>(
  ctx: QueryCtx | MutationCtx,
  tableName:
    | "categories"
    | "pointTypes"
    | "actionDefinitions"
    | "ticketDefinitions"
    | "questDefinitions"
    | "questQueueEntries"
    | "aiProfiles"
    | "worldProfiles",
  familyId: string,
  configVersionId: string,
): Promise<T[]> {
  return (await ctx.db
    .query(tableName)
    .withIndex("by_family_version", (query) =>
      query.eq("familyId", familyId).eq("configVersionId", configVersionId),
    )
    .collect()) as unknown as T[];
}

export async function loadFamilyGraph(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
  mode: "published" | "editable" = "published",
) {
  const familyDoc = await ctx.db.query("families").withIndex("by_domain_id", (query) => query.eq("id", familyId)).unique();
  if (!familyDoc) {
    throw new Error("Family not found.");
  }
  const family = asFamily(familyDoc);
  const configVersion =
    mode === "editable"
      ? (await getDraftConfigVersion(ctx, familyId)) ?? (await getPublishedConfigVersion(ctx, familyId))
      : await getPublishedConfigVersion(ctx, familyId);
  if (!configVersion) {
    throw new Error("No config version found.");
  }

  const [childrenDocs, categoryDocs, pointTypeDocs, actionDocs, ticketDocs, questDocs, queueDocs, aiDocs, worldDocs, slotDocs, eventDocs] =
    await Promise.all([
      ctx.db.query("children").withIndex("by_family", (query) => query.eq("familyId", familyId)).collect(),
      collectConfigRows<Record<string, unknown>>(ctx, "categories", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "pointTypes", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "actionDefinitions", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "ticketDefinitions", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "questDefinitions", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "questQueueEntries", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "aiProfiles", familyId, configVersion.id),
      collectConfigRows<Record<string, unknown>>(ctx, "worldProfiles", familyId, configVersion.id),
      ctx.db.query("worldSlotValues").withIndex("by_family_slot", (query) => query.eq("familyId", familyId)).collect(),
      ctx.db.query("events").withIndex("by_family", (query) => query.eq("familyId", familyId)).collect(),
    ]);

  const children = childrenDocs.map((doc) => asChild(doc));
  const categories = categoryDocs.map((doc) => asCategory(doc));
  const pointTypes = pointTypeDocs.map((doc) => asPointType(doc));
  const actionDefinitions = actionDocs.map((doc) => asActionDefinition(doc));
  const ticketDefinitions = ticketDocs.map((doc) => asTicketDefinition(doc));
  const questDefinitions = questDocs.map((doc) => asQuestDefinition(doc));
  const questQueueEntries = queueDocs.map((doc) => asQuestQueueEntry(doc));
  const aiProfile = aiDocs[0] ? asAiProfile(aiDocs[0]) : null;
  const worldProfile = worldDocs[0] ? asWorldProfile(worldDocs[0]) : null;
  const worldSlotValues = slotDocs.map((doc) => asWorldSlotValue(doc));
  const events = eventDocs.map((doc) => asEvent(doc));

  return {
    family,
    configVersion,
    children,
    categories,
    pointTypes,
    actionDefinitions,
    ticketDefinitions,
    questDefinitions,
    questQueueEntries,
    aiProfile,
    worldProfile,
    worldSlotValues,
    events,
  };
}

export async function buildDashboardView(ctx: QueryCtx | MutationCtx, familyId: string) {
  const graph = await loadFamilyGraph(ctx, familyId, "published");
  const projection = buildFamilyProjection({
    family: graph.family,
    children: graph.children,
    pointTypes: graph.pointTypes,
    actionDefinitions: graph.actionDefinitions,
    ticketDefinitions: graph.ticketDefinitions,
    questDefinitions: graph.questDefinitions,
    questQueueEntries: graph.questQueueEntries,
    events: graph.events,
    unlockDefinitions,
    nowIso: new Date().toISOString(),
  });

  return {
    ...graph,
    projection,
  };
}

export async function buildKidHomeView(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
  childId: string,
) {
  const dashboard = await buildDashboardView(ctx, familyId);
  const child = dashboard.children.find((item) => item.id === childId);
  if (!child) {
    throw new Error("Child not found.");
  }

  const personalWorldId = getCompiledMaps()[0]?.initialWorldByScope.child ?? "home_base";
  const sharedWorldId = getCompiledMaps()[0]?.initialWorldByScope.family_shared ?? "shared_garden";

  return {
    child,
    family: dashboard.family,
    balances: dashboard.projection.balancesByChild[childId] ?? {},
    unlockedIds:
      dashboard.projection.unlockedIdsByOwner[`child:${childId}`] ?? [],
    sharedUnlockedIds:
      dashboard.projection.unlockedIdsByOwner[`family_shared:${dashboard.family.id}`] ?? [],
    recentActivity: dashboard.projection.recentActivity.filter((item) => item.childId === childId).slice(0, 12),
    activeQuests: dashboard.projection.activeQuestProgress.filter(
      (quest) =>
        (quest.ownerScopeType === "child" && quest.ownerScopeId === childId) ||
        quest.ownerScopeType === "family_shared",
    ),
    availableActions: dashboard.actionDefinitions
      .filter((action) => action.status === "active")
      .map((action) => ({
        ...action,
        availability: dashboard.projection.actionAvailabilityByChild[childId]?.[action.id] ?? {
          allowed: true,
          nextAvailableAt: null,
          windowUsage: 0,
        },
      })),
    ticketCatalog: dashboard.ticketDefinitions.map((ticket) => ({
      ...ticket,
      affordable:
        (dashboard.projection.balancesByChild[childId]?.[ticket.pointTypeId] ?? 0) >= ticket.costPoints,
      availability: dashboard.projection.ticketAvailabilityByChild[childId]?.[ticket.id] ?? {
        allowed: true,
        nextAvailableAt: null,
        windowUsage: 0,
      },
    })),
    worldMap: getCompiledMaps()[0] ?? null,
    personalWorld: getCompiledWorld(personalWorldId),
    sharedWorld: getCompiledWorld(sharedWorldId),
    worldSlotValues: dashboard.worldSlotValues,
    aiProfile: dashboard.aiProfile,
    worldProfile: dashboard.worldProfile,
  };
}

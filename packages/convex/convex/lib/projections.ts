import {
  buildFamilyProjection,
  getLocalDateKey,
  type DomainEvent,
} from "@repo/domain";
import {
  getCompiledMaps,
  getCompiledWorld,
  getCompiledWorlds,
  unlockDefinitions,
} from "@repo/game-world-content";
import {
  createInitialWorldState,
  serializePersistentWorldState,
  type WorldPersistentState,
} from "@repo/game-world-runtime";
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
  asWorldParameterValue,
} from "./serializers";
import { getDraftConfigVersion, getPublishedConfigVersion } from "./config";
import { parseJsonSafely } from "./security";

type PointSummary = {
  pointTypeId: string;
  pointTypeName: string;
  amount: number;
};

type KidWorldStateSnapshot = {
  id: string;
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  contentRevision: string;
  state: WorldPersistentState;
  updatedAt: string;
};

function getActiveActionEvents(
  events: DomainEvent[],
): Extract<DomainEvent, { kind: "action_logged" }>[] {
  const voidedIds = new Set(
    events
      .filter((event) => event.kind === "action_voided")
      .map((event) => event.originalEventId),
  );
  return events.filter(
    (event): event is Extract<DomainEvent, { kind: "action_logged" }> =>
      event.kind === "action_logged" && !voidedIds.has(event.eventId),
  );
}

function buildTodayPointsSummary(
  events: DomainEvent[],
  childId: string,
  timeZone: string,
  nowIso: string,
): {
  total: number;
  byPointType: PointSummary[];
  featured: PointSummary | null;
} {
  const todayKey = getLocalDateKey(nowIso, timeZone);
  const totals = new Map<string, PointSummary>();

  for (const event of getActiveActionEvents(events)) {
    if (event.childId !== childId || event.localDate !== todayKey) {
      continue;
    }
    const current = totals.get(event.snapshot.pointTypeId) ?? {
      pointTypeId: event.snapshot.pointTypeId,
      pointTypeName: event.snapshot.pointTypeName,
      amount: 0,
    };
    current.amount += event.snapshot.pointsAwarded;
    totals.set(current.pointTypeId, current);
  }

  for (const event of events) {
    if (
      event.kind !== "points_adjusted" ||
      event.childId !== childId ||
      event.delta <= 0
    ) {
      continue;
    }
    if (getLocalDateKey(event.occurredAt, timeZone) !== todayKey) {
      continue;
    }
    const current = totals.get(event.pointTypeId) ?? {
      pointTypeId: event.pointTypeId,
      pointTypeName: event.pointTypeName,
      amount: 0,
    };
    current.amount += event.delta;
    totals.set(current.pointTypeId, current);
  }

  const byPointType = [...totals.values()].sort((left, right) =>
    right.amount === left.amount
      ? left.pointTypeName.localeCompare(right.pointTypeName)
      : right.amount - left.amount,
  );

  return {
    total: byPointType.reduce((sum, entry) => sum + entry.amount, 0),
    byPointType,
    featured: byPointType[0] ?? null,
  };
}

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

async function collectKidWorldStates(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
  childId: string,
): Promise<KidWorldStateSnapshot[]> {
  const [childWorldStateDocs, sharedWorldStateDocs] = await Promise.all([
    ctx.db
      .query("worldStates")
      .withIndex("by_family_owner", (query) =>
        query
          .eq("familyId", familyId)
          .eq("ownerScopeType", "child")
          .eq("ownerScopeId", childId),
      )
      .collect(),
    ctx.db
      .query("worldStates")
      .withIndex("by_family_owner", (query) =>
        query
          .eq("familyId", familyId)
          .eq("ownerScopeType", "family_shared")
          .eq("ownerScopeId", familyId),
      )
      .collect(),
  ]);

  return [...childWorldStateDocs, ...sharedWorldStateDocs]
    .map((doc) => {
      const manifest = getCompiledWorld(doc.worldId);
      if (!manifest) {
        return null;
      }

      const parsed = parseJsonSafely<Partial<WorldPersistentState>>(
        doc.stateJson,
        {},
      );
      return {
        id: doc.id,
        ownerScopeType: doc.ownerScopeType,
        ownerScopeId: doc.ownerScopeId,
        worldId: doc.worldId,
        contentRevision: manifest.contentRevision,
        state: serializePersistentWorldState(
          createInitialWorldState(manifest, parsed),
        ),
        updatedAt: doc.updatedAt,
      } satisfies KidWorldStateSnapshot;
    })
    .filter((value): value is KidWorldStateSnapshot => value !== null);
}

export async function loadFamilyGraph(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
  mode: "published" | "editable" = "published",
) {
  const familyDoc = await ctx.db
    .query("families")
    .withIndex("by_domain_id", (query) => query.eq("id", familyId))
    .unique();
  if (!familyDoc) {
    throw new Error("Family not found.");
  }
  const family = asFamily(familyDoc);
  const configVersion =
    mode === "editable"
      ? ((await getDraftConfigVersion(ctx, familyId)) ??
        (await getPublishedConfigVersion(ctx, familyId)))
      : await getPublishedConfigVersion(ctx, familyId);
  if (!configVersion) {
    throw new Error("No config version found.");
  }

  const [
    childrenDocs,
    categoryDocs,
    pointTypeDocs,
    actionDocs,
    ticketDocs,
    questDocs,
    queueDocs,
    aiDocs,
    worldDocs,
    parameterDocs,
    eventDocs,
  ] = await Promise.all([
    ctx.db
      .query("children")
      .withIndex("by_family", (query) => query.eq("familyId", familyId))
      .collect(),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "categories",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "pointTypes",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "actionDefinitions",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "ticketDefinitions",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "questDefinitions",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "questQueueEntries",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "aiProfiles",
      familyId,
      configVersion.id,
    ),
    collectConfigRows<Record<string, unknown>>(
      ctx,
      "worldProfiles",
      familyId,
      configVersion.id,
    ),
    ctx.db
      .query("worldParameterValues")
      .withIndex("by_family_parameter", (query) =>
        query.eq("familyId", familyId),
      )
      .collect(),
    ctx.db
      .query("events")
      .withIndex("by_family", (query) => query.eq("familyId", familyId))
      .collect(),
  ]);

  const children = childrenDocs
    .map((doc) => asChild(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const categories = categoryDocs
    .map((doc) => asCategory(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const pointTypes = pointTypeDocs
    .map((doc) => asPointType(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const actionDefinitions = actionDocs
    .map((doc) => asActionDefinition(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const ticketDefinitions = ticketDocs
    .map((doc) => asTicketDefinition(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const questDefinitions = questDocs
    .map((doc) => asQuestDefinition(doc))
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const questQueueEntries = queueDocs.map((doc) => asQuestQueueEntry(doc));
  const aiProfile = aiDocs[0] ? asAiProfile(aiDocs[0]) : null;
  const worldProfile = worldDocs[0] ? asWorldProfile(worldDocs[0]) : null;
  const worldParameterValues = parameterDocs.map((doc) =>
    asWorldParameterValue(doc),
  );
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
    worldParameterValues,
    events,
  };
}

export async function buildDashboardView(
  ctx: QueryCtx | MutationCtx,
  familyId: string,
) {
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
  const worldStates = await collectKidWorldStates(ctx, familyId, childId);
  const child = dashboard.children.find((item) => item.id === childId);
  if (!child) {
    throw new Error("Child not found.");
  }

  const worldMap = getCompiledMaps()[0] ?? null;
  const personalWorldId = worldMap?.initialWorldByScope.child ?? "home_base";
  const sharedWorldId =
    worldMap?.initialWorldByScope.family_shared ?? "shared_garden";
  const compiledWorldById = new Map(
    getCompiledWorlds().map((world) => [world.id, world]),
  );
  const availableWorlds = worldMap
    ? worldMap.nodes
        .map((node) => compiledWorldById.get(node.worldId) ?? null)
        .filter((world): world is NonNullable<typeof world> => world !== null)
    : [
        getCompiledWorld(personalWorldId),
        getCompiledWorld(sharedWorldId),
      ].filter((world): world is NonNullable<typeof world> => world !== null);

  return {
    child,
    family: dashboard.family,
    pointTypes: dashboard.pointTypes,
    balances: dashboard.projection.balancesByChild[childId] ?? {},
    todayPointsSummary: buildTodayPointsSummary(
      dashboard.events,
      childId,
      dashboard.family.timezone,
      new Date().toISOString(),
    ),
    unlockedIds:
      dashboard.projection.unlockedIdsByOwner[`child:${childId}`] ?? [],
    sharedUnlockedIds:
      dashboard.projection.unlockedIdsByOwner[
        `family_shared:${dashboard.family.id}`
      ] ?? [],
    recentActivity: dashboard.projection.recentActivity
      .filter((item) => item.childId === childId)
      .slice(0, 12),
    activeQuests: dashboard.projection.activeQuestProgress.filter(
      (quest) =>
        (quest.ownerScopeType === "child" && quest.ownerScopeId === childId) ||
        quest.ownerScopeType === "family_shared",
    ),
    availableActions: dashboard.actionDefinitions
      .filter((action) => action.status === "active")
      .map((action) => ({
        ...action,
        availability: dashboard.projection.actionAvailabilityByChild[childId]?.[
          action.id
        ] ?? {
          allowed: true,
          nextAvailableAt: null,
          windowUsage: 0,
        },
      })),
    ticketCatalog: dashboard.ticketDefinitions.map((ticket) => ({
      ...ticket,
      affordable:
        (dashboard.projection.balancesByChild[childId]?.[ticket.pointTypeId] ??
          0) >= ticket.costPoints,
      availability: dashboard.projection.ticketAvailabilityByChild[childId]?.[
        ticket.id
      ] ?? {
        allowed: true,
        nextAvailableAt: null,
        windowUsage: 0,
      },
    })),
    worldMap,
    availableWorlds,
    personalWorld: getCompiledWorld(personalWorldId),
    sharedWorld: getCompiledWorld(sharedWorldId),
    worldStates,
    worldParameterValues: dashboard.worldParameterValues,
    aiProfile: dashboard.aiProfile,
    worldProfile: dashboard.worldProfile,
  };
}

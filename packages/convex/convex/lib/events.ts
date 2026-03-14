import {
  createStableId,
  getLocalDateKey,
  type ActionDefinition,
  type ChildProfile,
  type DomainEvent,
  type PointType,
  type TicketDefinition,
} from "@repo/domain";

import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { buildDashboardView, loadFamilyGraph } from "./projections";

async function hasEventIdempotencyKey(
  ctx: MutationCtx,
  familyId: string,
  idempotencyKey: string,
) {
  const existing = await ctx.db
    .query("events")
    .withIndex("by_family_idempotency", (query) =>
      query.eq("familyId", familyId).eq("idempotencyKey", idempotencyKey),
    )
    .first();
  return Boolean(existing);
}

export async function insertDomainEvent(ctx: MutationCtx, event: DomainEvent) {
  if ("idempotencyKey" in event && event.idempotencyKey) {
    const exists = await hasEventIdempotencyKey(ctx, event.familyId, event.idempotencyKey);
    if (exists) {
      return null;
    }
  }

  await ctx.db.insert("events", {
    eventId: event.eventId,
    familyId: event.familyId,
    kind: event.kind,
    occurredAt: event.occurredAt,
    childId: "childId" in event ? event.childId : undefined,
    ownerScopeType: "ownerScopeType" in event ? event.ownerScopeType : undefined,
    ownerScopeId: "ownerScopeId" in event ? event.ownerScopeId : undefined,
    localDate: "localDate" in event ? event.localDate : undefined,
    idempotencyKey: "idempotencyKey" in event ? event.idempotencyKey : undefined,
    payload: event,
  });
  return event;
}

function makeActionEvent(params: {
  familyId: string;
  childId: string;
  action: ActionDefinition;
  pointType: PointType;
  occurredAt: string;
  timeZone: string;
  actorMembershipId: string;
  source: "parent_quick_add" | "child_request_approved";
  idempotencyKey: string;
}): DomainEvent {
  return {
    kind: "action_logged",
    eventId: createStableId("evt"),
    familyId: params.familyId,
    childId: params.childId,
    occurredAt: params.occurredAt,
    localDate: getLocalDateKey(params.occurredAt, params.timeZone),
    idempotencyKey: params.idempotencyKey,
    source: params.source,
    actorMembershipId: params.actorMembershipId,
    snapshot: {
      actionDefinitionId: params.action.id,
      actionName: params.action.name,
      pointTypeId: params.pointType.id,
      pointTypeName: params.pointType.name,
      pointsAwarded: params.action.pointsAwarded,
      categoryId: params.action.categoryId,
    },
  };
}

async function activateNextQueuedQuest(
  ctx: MutationCtx,
  familyId: string,
  configVersionId: string,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
) {
  const queued = await ctx.db
    .query("questQueueEntries")
    .withIndex("by_family_owner", (query) =>
      query.eq("familyId", familyId).eq("ownerScopeType", ownerScopeType).eq("ownerScopeId", ownerScopeId),
    )
    .collect();
  const activeCount = queued.filter((entry) => entry.configVersionId === configVersionId && entry.state === "active").length;
  if (activeCount >= 5) {
    return;
  }
  const next = queued
    .filter((entry) => entry.configVersionId === configVersionId && entry.state === "queued")
    .sort((left, right) => left.position - right.position)[0];
  if (next) {
    await ctx.db.patch(next._id, {
      state: "active",
      activatedAt: new Date().toISOString(),
    });
  }
}

export async function materializeProgression(ctx: MutationCtx, familyId: string) {
  const dashboard = await buildDashboardView(ctx, familyId);
  const now = new Date().toISOString();
  for (const candidate of dashboard.projection.completionCandidates) {
    const quest = dashboard.questDefinitions.find((item) => item.id === candidate.questDefinitionId);
    if (!quest) {
      continue;
    }

    const completionEventId = createStableId("evt");
    await insertDomainEvent(ctx, {
      kind: "quest_completed",
      eventId: completionEventId,
      familyId,
      ownerScopeType: candidate.ownerScopeType,
      ownerScopeId: candidate.ownerScopeId,
      occurredAt: now,
      snapshot: {
        questDefinitionId: quest.id,
        questName: quest.name,
        scale: quest.scale,
        scopeType: quest.scopeType,
      },
    });

    if (candidate.unlockDefinitionId) {
      await insertDomainEvent(ctx, {
        kind: "unlock_granted",
        eventId: createStableId("evt"),
        familyId,
        ownerScopeType: candidate.ownerScopeType,
        ownerScopeId: candidate.ownerScopeId,
        occurredAt: now,
        unlockDefinitionId: candidate.unlockDefinitionId,
        questCompletedEventId: completionEventId,
      });
    }

    const queueEntry = dashboard.questQueueEntries.find(
      (entry) =>
        entry.questDefinitionId === candidate.questDefinitionId &&
        entry.ownerScopeType === candidate.ownerScopeType &&
        entry.ownerScopeId === candidate.ownerScopeId,
    );
    if (queueEntry) {
      const stored = await ctx.db
        .query("questQueueEntries")
        .withIndex("by_family_owner", (query) =>
          query.eq("familyId", familyId).eq("ownerScopeType", queueEntry.ownerScopeType).eq("ownerScopeId", queueEntry.ownerScopeId),
        )
        .collect();
      const match = stored.find((entry) => entry.id === queueEntry.id);
      if (match) {
        await ctx.db.patch(match._id, { state: "completed" });
        await activateNextQueuedQuest(
          ctx,
          familyId,
          dashboard.configVersion.id,
          queueEntry.ownerScopeType,
          queueEntry.ownerScopeId,
        );
      }
    }
  }
}

export async function scheduleMessagePreparation(
  ctx: MutationCtx,
  params: { familyId: string; childId: string; reason: string },
) {
  const child = await ctx.db
    .query("children")
    .withIndex("by_domain_id", (query) => query.eq("id", params.childId))
    .unique();
  if (!child || child.familyId !== params.familyId) {
    throw new Error("Child not found.");
  }
  const existing = await ctx.db
    .query("messagePreparationJobs")
    .withIndex("by_child_character_reason", (query) =>
      query
        .eq("familyId", params.familyId)
        .eq("childId", params.childId)
        .eq("characterId", child.selectedCharacterId)
        .eq("reason", params.reason),
    )
    .unique();
  const token = (existing?.token ?? 0) + 1;
  const now = new Date().toISOString();
  let jobId = existing?.id;
  if (existing) {
    await ctx.db.patch(existing._id, {
      token,
      requestedAt: now,
    });
  } else {
    jobId = createStableId("prep");
    await ctx.db.insert("messagePreparationJobs", {
      id: jobId,
      familyId: params.familyId,
      childId: params.childId,
      characterId: child.selectedCharacterId,
      reason: params.reason,
      token,
      requestedAt: now,
    });
  }
  if (!jobId) {
    throw new Error("Message preparation job could not be created.");
  }
  await ctx.scheduler.runAfter(2000, internal.characterNode.prepareScheduledMessage, {
    jobId,
    token,
  });
}

export function resolvePointType(pointTypes: PointType[], pointTypeId: string) {
  const pointType = pointTypes.find((item) => item.id === pointTypeId);
  if (!pointType) {
    throw new Error("Point type not found.");
  }
  return pointType;
}

export function resolveAction(actionDefinitions: ActionDefinition[], actionDefinitionId: string) {
  const action = actionDefinitions.find((item) => item.id === actionDefinitionId);
  if (!action) {
    throw new Error("Action not found.");
  }
  return action;
}

export function resolveTicket(ticketDefinitions: TicketDefinition[], ticketDefinitionId: string) {
  const ticket = ticketDefinitions.find((item) => item.id === ticketDefinitionId);
  if (!ticket) {
    throw new Error("Ticket not found.");
  }
  return ticket;
}

export async function logActionForChildren(ctx: MutationCtx, params: {
  familyId: string;
  childIds: string[];
  actionDefinitionId: string;
  actorMembershipId: string;
  source: "parent_quick_add" | "child_request_approved";
  noteText?: string | null;
  idempotencyKey: string;
}) {
  const graph = await loadFamilyGraph(ctx, params.familyId, "published");
  const action = resolveAction(graph.actionDefinitions, params.actionDefinitionId);
  const pointType = resolvePointType(graph.pointTypes, action.pointTypeId);
  const now = new Date().toISOString();
  const dashboard = await buildDashboardView(ctx, params.familyId);

  for (const childId of params.childIds) {
    const child = graph.children.find((item) => item.id === childId);
    if (!child) {
      throw new Error("Child not found.");
    }
    const availability = dashboard.projection.actionAvailabilityByChild[childId]?.[action.id];
    if (availability && !availability.allowed) {
      throw new Error("This action is currently rate limited.");
    }
    await insertDomainEvent(
      ctx,
      makeActionEvent({
        familyId: params.familyId,
        childId: child.id,
        action,
        pointType,
        occurredAt: now,
        timeZone: graph.family.timezone,
        actorMembershipId: params.actorMembershipId,
        source: params.source,
        idempotencyKey: `${params.idempotencyKey}:${child.id}`,
      }),
    );
    if (params.noteText) {
      await insertDomainEvent(ctx, {
        kind: "parent_note_logged",
        eventId: createStableId("evt"),
        familyId: params.familyId,
        childId: child.id,
        occurredAt: now,
        noteType: "shout_out",
        noteText: params.noteText,
        actorMembershipId: params.actorMembershipId,
      });
      await scheduleMessagePreparation(ctx, {
        familyId: params.familyId,
        childId: child.id,
        reason: "daily_open",
      });
    }
  }

  await materializeProgression(ctx, params.familyId);
}

export async function ensureChildBelongsToFamily(children: ChildProfile[], childId: string) {
  const child = children.find((item) => item.id === childId);
  if (!child) {
    throw new Error("Child not found.");
  }
  return child;
}

import {
  selectNextUnlockDefinitionId,
  type DomainEvent,
} from "@repo/domain";
import { unlockDefinitions } from "@repo/game-world-content";

import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  asEvent,
  asQuestDefinition,
  asQuestQueueEntry,
} from "./serializers";

const maxActiveQuestCount = 3;

type QueueCtx = QueryCtx | MutationCtx;

async function collectQuestDefinitions(
  ctx: QueueCtx,
  familyId: string,
  configVersionId: string,
) {
  const docs = await ctx.db
    .query("questDefinitions")
    .withIndex("by_family_version", (query) =>
      query.eq("familyId", familyId).eq("configVersionId", configVersionId),
    )
    .collect();
  return docs.map((doc) => asQuestDefinition(doc));
}

async function collectQuestQueueEntries(
  ctx: QueueCtx,
  familyId: string,
  configVersionId: string,
) {
  const docs = await ctx.db
    .query("questQueueEntries")
    .withIndex("by_family_version", (query) =>
      query.eq("familyId", familyId).eq("configVersionId", configVersionId),
    )
    .collect();
  return docs.map((doc) => asQuestQueueEntry(doc));
}

async function collectFamilyEvents(ctx: QueueCtx, familyId: string) {
  const docs = await ctx.db
    .query("events")
    .withIndex("by_family", (query) => query.eq("familyId", familyId))
    .collect();
  return docs.map((doc) => asEvent(doc));
}

function buildReservedUnlockIds(
  events: DomainEvent[],
  queueEntries: Awaited<ReturnType<typeof collectQuestQueueEntries>>,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
  excludeQueueEntryId?: string,
) {
  const reservedUnlockIds = new Set<string>();

  for (const event of events) {
    if (
      event.kind === "unlock_granted" &&
      event.ownerScopeType === ownerScopeType &&
      event.ownerScopeId === ownerScopeId
    ) {
      reservedUnlockIds.add(event.unlockDefinitionId);
    }
  }

  for (const entry of queueEntries) {
    if (entry.id === excludeQueueEntryId) {
      continue;
    }
    if (
      entry.ownerScopeType !== ownerScopeType ||
      entry.ownerScopeId !== ownerScopeId
    ) {
      continue;
    }
    if (entry.state !== "active" && entry.state !== "queued") {
      continue;
    }
    reservedUnlockIds.add(entry.assignedUnlockDefinitionId);
  }

  return reservedUnlockIds;
}

export async function assignUnlockDefinitionToQueueEntry(
  ctx: QueueCtx,
  params: {
    familyId: string;
    configVersionId: string;
    ownerScopeType: "child" | "family_shared";
    ownerScopeId: string;
    questDefinitionId: string;
    excludeQueueEntryId?: string;
  },
) {
  const [questDefinitions, queueEntries, events] = await Promise.all([
    collectQuestDefinitions(ctx, params.familyId, params.configVersionId),
    collectQuestQueueEntries(ctx, params.familyId, params.configVersionId),
    collectFamilyEvents(ctx, params.familyId),
  ]);
  const quest = questDefinitions.find(
    (entry) => entry.id === params.questDefinitionId,
  );
  if (!quest) {
    throw new Error(`Quest "${params.questDefinitionId}" not found.`);
  }

  const reservedUnlockIds = buildReservedUnlockIds(
    events,
    queueEntries,
    params.ownerScopeType,
    params.ownerScopeId,
    params.excludeQueueEntryId,
  );
  const assignedUnlockDefinitionId = selectNextUnlockDefinitionId(
    quest,
    unlockDefinitions,
    reservedUnlockIds,
  );

  if (!assignedUnlockDefinitionId) {
    throw new Error(
      `Quest "${quest.id}" for ${params.ownerScopeType}:${params.ownerScopeId} could not be paired with an eligible unlock.`,
    );
  }

  return assignedUnlockDefinitionId;
}

export async function resolveQueueEntryState(
  ctx: QueueCtx,
  params: {
    familyId: string;
    configVersionId: string;
    ownerScopeType: "child" | "family_shared";
    ownerScopeId: string;
    desiredState: "queued" | "active" | "completed" | "canceled";
    excludeQueueEntryId?: string;
  },
) {
  if (
    params.desiredState === "completed" ||
    params.desiredState === "canceled"
  ) {
    return params.desiredState;
  }

  const queueEntries = await collectQuestQueueEntries(
    ctx,
    params.familyId,
    params.configVersionId,
  );
  const activeCount = queueEntries.filter(
    (entry) =>
      entry.id !== params.excludeQueueEntryId &&
      entry.ownerScopeType === params.ownerScopeType &&
      entry.ownerScopeId === params.ownerScopeId &&
      entry.state === "active",
  ).length;

  return activeCount < maxActiveQuestCount ? "active" : "queued";
}

export async function activateNextQueuedQuest(
  ctx: MutationCtx,
  familyId: string,
  configVersionId: string,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
) {
  const queued = await ctx.db
    .query("questQueueEntries")
    .withIndex("by_family_owner", (query) =>
      query
        .eq("familyId", familyId)
        .eq("ownerScopeType", ownerScopeType)
        .eq("ownerScopeId", ownerScopeId),
    )
    .collect();
  const activeCount = queued.filter(
    (entry) => entry.configVersionId === configVersionId && entry.state === "active",
  ).length;
  if (activeCount >= maxActiveQuestCount) {
    return;
  }

  const next = queued
    .filter(
      (entry) =>
        entry.configVersionId === configVersionId && entry.state === "queued",
    )
    .sort((left, right) => left.position - right.position)[0];
  if (!next) {
    return;
  }

  await ctx.db.patch(next._id, {
    state: "active",
    activatedAt: new Date().toISOString(),
  });
}

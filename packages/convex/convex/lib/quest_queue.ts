import {
  selectNextUnlockDefinitionId,
  type DomainEvent,
  type Quest,
} from "@repo/domain";
import { unlockDefinitions } from "@repo/game-world-content";

import type { MutationCtx, QueryCtx } from "../_generated/server";
import { asEvent, asQuest } from "./serializers";

const maxActiveQuestCount = 3;

type QueueCtx = QueryCtx | MutationCtx;
type QuestSelectionInput = Pick<
  Quest,
  "id" | "ownerScopeType" | "ownerScopeId" | "preferredTheme"
>;

async function collectQuests(ctx: QueueCtx, familyId: string) {
  const docs = await ctx.db
    .query("quests")
    .withIndex("by_family", (query) => query.eq("familyId", familyId))
    .collect();
  return docs.map((doc) => asQuest(doc));
}

async function collectFamilyEvents(ctx: QueueCtx, familyId: string) {
  const docs = await ctx.db
    .query("events")
    .withIndex("by_family", (query) => query.eq("familyId", familyId))
    .collect();
  return docs.flatMap((doc) => {
    const event = asEvent(doc);
    return event ? [event] : [];
  });
}

function buildReservedUnlockIds(
  events: DomainEvent[],
  quests: Quest[],
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
  excludeQuestId?: string,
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

  for (const quest of quests) {
    if (quest.id === excludeQuestId) {
      continue;
    }
    if (
      quest.ownerScopeType !== ownerScopeType ||
      quest.ownerScopeId !== ownerScopeId
    ) {
      continue;
    }
    if (quest.state !== "active" && quest.state !== "queued") {
      continue;
    }
    reservedUnlockIds.add(quest.assignedUnlockDefinitionId);
  }

  return reservedUnlockIds;
}

export async function selectAssignedUnlockDefinitionId(
  ctx: QueueCtx,
  params: {
    familyId: string;
    quest: QuestSelectionInput;
    excludeQuestId?: string;
  },
) {
  const [quests, events] = await Promise.all([
    collectQuests(ctx, params.familyId),
    collectFamilyEvents(ctx, params.familyId),
  ]);

  const reservedUnlockIds = buildReservedUnlockIds(
    events,
    quests,
    params.quest.ownerScopeType,
    params.quest.ownerScopeId,
    params.excludeQuestId,
  );
  const assignedUnlockDefinitionId = selectNextUnlockDefinitionId(
    params.quest,
    unlockDefinitions,
    reservedUnlockIds,
  );

  if (!assignedUnlockDefinitionId) {
    throw new Error(
      `Quest "${params.quest.id}" for ${params.quest.ownerScopeType}:${params.quest.ownerScopeId} could not be paired with an eligible unlock.`,
    );
  }

  return assignedUnlockDefinitionId;
}

export async function resolveQuestState(
  ctx: QueueCtx,
  params: {
    familyId: string;
    ownerScopeType: "child" | "family_shared";
    ownerScopeId: string;
    desiredState: Quest["state"];
    excludeQuestId?: string;
  },
) {
  if (
    params.desiredState === "completed" ||
    params.desiredState === "canceled"
  ) {
    return params.desiredState;
  }

  const quests = await collectQuests(ctx, params.familyId);
  const activeCount = quests.filter(
    (quest) =>
      quest.id !== params.excludeQuestId &&
      quest.ownerScopeType === params.ownerScopeType &&
      quest.ownerScopeId === params.ownerScopeId &&
      quest.state === "active",
  ).length;

  return activeCount < maxActiveQuestCount ? "active" : "queued";
}

export async function activateNextQueuedQuest(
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

  const activeCount = quests.filter((quest) => quest.state === "active").length;
  if (activeCount >= maxActiveQuestCount) {
    return;
  }

  const next = quests
    .filter((quest) => quest.state === "queued")
    .sort((left, right) => {
      if (left.position !== right.position) {
        return left.position - right.position;
      }
      return left.id.localeCompare(right.id);
    })[0];
  if (!next) {
    return;
  }

  await ctx.db.patch(next._id, {
    state: "active",
    activatedAt: new Date().toISOString(),
  });
}

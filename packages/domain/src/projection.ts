import type {
  ActionDefinition,
  ChildProfile,
  DomainEvent,
  Family,
  PointType,
  Quest,
  RateLimitPolicy,
  TicketDefinition,
  UnlockDefinition,
} from "./schemas";
import { evaluateRateLimit } from "./rate-limits";

export type OwnerScope = {
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
};

export type BalanceMap = Record<string, Record<string, number>>;

export type ActivityEntry = {
  id: string;
  childId: string;
  occurredAt: string;
  title: string;
  subtitle: string;
  kind:
    | "action"
    | "correction"
    | "ticket_request"
    | "ticket_purchase"
    | "quest"
    | "unlock"
    | "note"
    | "action_request";
};

export type QuestProgress = {
  questId: string;
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  currentValue: number;
  targetValue: number;
  isCompleted: boolean;
  activatedAt: string;
  questName: string;
  challengeLabel: string;
  progressLabel: string;
  unlockDefinitionId: string | null;
  unlockName: string | null;
};

export type QuestBookEntry = {
  questId: string;
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  queuePosition: number;
  state: Quest["state"];
  questName: string;
  currentValue: number;
  targetValue: number;
  progressLabel: string;
  activatedAt: string | null;
  completedAt: string | null;
  unlockDefinitionId: string | null;
  unlockName: string | null;
};

export type CompletionCandidate = {
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  questId: string;
  unlockDefinitionId: string | null;
};

export type FamilyProjectionInput = {
  family: Family;
  children: ChildProfile[];
  pointTypes: PointType[];
  actionDefinitions: ActionDefinition[];
  ticketDefinitions: TicketDefinition[];
  quests: Quest[];
  events: DomainEvent[];
  unlockDefinitions: readonly UnlockDefinition[];
  nowIso: string;
};

export type FamilyProjection = {
  balancesByChild: BalanceMap;
  actionAvailabilityByChild: Record<
    string,
    Record<string, ReturnType<typeof evaluateRateLimit>>
  >;
  ticketAvailabilityByChild: Record<
    string,
    Record<string, ReturnType<typeof evaluateRateLimit>>
  >;
  activeQuestProgress: QuestProgress[];
  questBookEntries: QuestBookEntry[];
  recentActivity: ActivityEntry[];
  unlockedIdsByOwner: Record<string, string[]>;
  completionCandidates: CompletionCandidate[];
};

function ownerKey(scope: OwnerScope): string {
  return `${scope.ownerScopeType}:${scope.ownerScopeId}`;
}

function questOwnerKey(quest: Pick<Quest, "ownerScopeType" | "ownerScopeId">) {
  return `${quest.ownerScopeType}:${quest.ownerScopeId}`;
}

function getPointTypeName(pointTypes: PointType[], pointTypeId: string): string {
  return pointTypes.find((item) => item.id === pointTypeId)?.name ?? "Points";
}

function getActionName(
  actionDefinitions: ActionDefinition[],
  actionDefinitionId: string | null,
): string {
  if (!actionDefinitionId) {
    return "the activity";
  }
  return (
    actionDefinitions.find((item) => item.id === actionDefinitionId)?.name ??
    "the activity"
  );
}

function describeQuestChallenge(
  quest: Quest,
  pointTypes: PointType[],
  actionDefinitions: ActionDefinition[],
): string {
  const count = quest.templateParams.targetCount;
  const timesLabel = count === 1 ? "time" : "times";

  switch (quest.templateType) {
    case "action_count":
      return `Do ${getActionName(actionDefinitions, quest.templateParams.actionDefinitionId)} ${count} ${timesLabel}.`;
    case "co_action_count":
      return `Do ${getActionName(actionDefinitions, quest.templateParams.actionDefinitionId)} together ${count} ${timesLabel}.`;
    case "point_total_by_type":
      return `Earn ${count} ${getPointTypeName(pointTypes, quest.templateParams.pointTypeId ?? "")} points.`;
    case "timeboxed_point_total":
      return `Earn ${count} ${getPointTypeName(pointTypes, quest.templateParams.pointTypeId ?? "")} points in time.`;
    case "streak_by_action":
      return `Do ${getActionName(actionDefinitions, quest.templateParams.actionDefinitionId)} for ${count} days in a row.`;
    case "co_streak_by_action":
      return `Do ${getActionName(actionDefinitions, quest.templateParams.actionDefinitionId)} together for ${count} days in a row.`;
    case "timeboxed_action_count":
      return `Do ${getActionName(actionDefinitions, quest.templateParams.actionDefinitionId)} ${count} ${timesLabel} before time runs out.`;
  }
}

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

function getActiveTicketRequestIds(events: DomainEvent[]): Set<string> {
  const rejected = new Set(
    events
      .filter((event) => event.kind === "ticket_request_rejected")
      .map((event) => event.requestEventId),
  );
  const purchased = new Set(
    events
      .filter((event) => event.kind === "ticket_purchased")
      .map((event) => event.requestEventId)
      .filter(Boolean),
  );
  return new Set(
    events
      .filter((event) => event.kind === "ticket_purchase_requested")
      .map((event) => event.eventId)
      .filter((eventId) => !rejected.has(eventId) && !purchased.has(eventId)),
  );
}

function getOpenActionRequestIds(events: DomainEvent[]): Set<string> {
  const resolved = new Set(
    events
      .filter((event) => event.kind === "action_request_resolved")
      .map((event) => event.requestEventId),
  );
  return new Set(
    events
      .filter((event) => event.kind === "action_request_submitted")
      .map((event) => event.eventId)
      .filter((eventId) => !resolved.has(eventId)),
  );
}

function deriveBalances(
  activeActions: Extract<DomainEvent, { kind: "action_logged" }>[],
  events: DomainEvent[],
  pointTypes: PointType[],
): BalanceMap {
  const balances: BalanceMap = {};
  for (const action of activeActions) {
    balances[action.childId] ??= {};
    balances[action.childId][action.snapshot.pointTypeId] ??= 0;
    balances[action.childId][action.snapshot.pointTypeId] +=
      action.snapshot.pointsAwarded;
  }

  for (const event of events) {
    if (event.kind === "points_adjusted") {
      balances[event.childId] ??= {};
      balances[event.childId][event.pointTypeId] ??= 0;
      balances[event.childId][event.pointTypeId] += event.delta;
    }
    if (event.kind === "ticket_purchased") {
      balances[event.childId] ??= {};
      balances[event.childId][event.snapshot.pointTypeId] ??= 0;
      balances[event.childId][event.snapshot.pointTypeId] -=
        event.snapshot.costPoints;
    }
  }

  for (const [childId, perPointType] of Object.entries(balances)) {
    for (const pointType of pointTypes) {
      perPointType[pointType.id] ??= 0;
    }
    balances[childId] = perPointType;
  }

  return balances;
}

function getEventsForPolicy(
  events: DomainEvent[],
  childId: string,
  predicate: (event: DomainEvent) => boolean,
): DomainEvent[] {
  return events.filter(
    (event) => predicate(event) && "childId" in event && event.childId === childId,
  );
}

function evaluateAvailabilityByChild<
  T extends { id: string; rateLimitPolicy: RateLimitPolicy },
>(
  definitions: T[],
  children: ChildProfile[],
  events: DomainEvent[],
  nowIso: string,
  timeZone: string,
  matcher: (definition: T) => (event: DomainEvent) => boolean,
): Record<string, Record<string, ReturnType<typeof evaluateRateLimit>>> {
  const result: Record<
    string,
    Record<string, ReturnType<typeof evaluateRateLimit>>
  > = {};
  for (const child of children) {
    result[child.id] = {};
    for (const definition of definitions) {
      result[child.id][definition.id] = evaluateRateLimit(
        definition.rateLimitPolicy,
        getEventsForPolicy(events, child.id, matcher(definition)),
        nowIso,
        timeZone,
      );
    }
  }
  return result;
}

function computeStreak(localDateKeys: string[]): number {
  const sorted = [...new Set(localDateKeys)].sort();
  let best = 0;
  let current = 0;
  let previous: Date | null = null;

  for (const key of sorted) {
    const currentDate = new Date(`${key}T00:00:00.000Z`);
    if (!previous) {
      current = 1;
    } else {
      const dayDiff = Math.round(
        (currentDate.getTime() - previous.getTime()) / 86400000,
      );
      current = dayDiff === 1 ? current + 1 : 1;
    }
    best = Math.max(best, current);
    previous = currentDate;
  }

  return best;
}

function filterQuestEvents(
  activeActions: Extract<DomainEvent, { kind: "action_logged" }>[],
  ownerScope: OwnerScope,
  familyChildIds: string[],
): Extract<DomainEvent, { kind: "action_logged" }>[] {
  if (ownerScope.ownerScopeType === "family_shared") {
    return activeActions.filter((event) => familyChildIds.includes(event.childId));
  }
  return activeActions.filter(
    (event) => event.childId === ownerScope.ownerScopeId,
  );
}

function calculateQuestValue(
  quest: Quest,
  matchingActions: Extract<DomainEvent, { kind: "action_logged" }>[],
): number {
  // Progress is derived from logged history. Quest records stay mutable for
  // lifecycle/admin control, but they do not own an incrementing progress field.
  const activationTime = quest.activatedAt ?? quest.createdAt;
  const filteredByActivation = matchingActions.filter((event) =>
    quest.templateParams.retroactive ? true : event.occurredAt >= activationTime,
  );
  const filteredByAction = quest.templateParams.actionDefinitionId
    ? filteredByActivation.filter(
        (event) =>
          event.snapshot.actionDefinitionId ===
          quest.templateParams.actionDefinitionId,
      )
    : filteredByActivation;
  const filteredByPoint = quest.templateParams.pointTypeId
    ? filteredByActivation.filter(
        (event) =>
          event.snapshot.pointTypeId === quest.templateParams.pointTypeId,
      )
    : filteredByActivation;
  const byTimebox = (
    events: Extract<DomainEvent, { kind: "action_logged" }>[],
  ) =>
    events.filter((event) => {
      if (quest.templateParams.durationDays) {
        const activationDate = new Date(activationTime);
        if (!Number.isNaN(activationDate.getTime())) {
          const endDate = new Date(activationDate);
          endDate.setUTCDate(
            endDate.getUTCDate() + quest.templateParams.durationDays,
          );
          if (event.occurredAt > endDate.toISOString()) {
            return false;
          }
        }
      }
      if (
        quest.templateParams.startAt &&
        event.occurredAt < quest.templateParams.startAt
      ) {
        return false;
      }
      if (
        quest.templateParams.endAt &&
        event.occurredAt > quest.templateParams.endAt
      ) {
        return false;
      }
      return true;
    });

  switch (quest.templateType) {
    case "action_count":
    case "co_action_count":
      return filteredByAction.length;
    case "point_total_by_type":
    case "timeboxed_point_total":
      return byTimebox(filteredByPoint).reduce(
        (sum, event) => sum + event.snapshot.pointsAwarded,
        0,
      );
    case "streak_by_action":
    case "co_streak_by_action":
      return computeStreak(filteredByAction.map((event) => event.localDate));
    case "timeboxed_action_count":
      return byTimebox(filteredByAction).length;
  }
}

function describeQuestProgress(
  quest: Quest,
  currentValue: number,
  pointTypes: PointType[],
): string {
  if (
    quest.templateType === "point_total_by_type" ||
    quest.templateType === "timeboxed_point_total"
  ) {
    return `${currentValue}/${quest.templateParams.targetCount} ${getPointTypeName(
      pointTypes,
      quest.templateParams.pointTypeId ?? "",
    )}`;
  }
  return `${currentValue}/${quest.templateParams.targetCount} done`;
}

function compareEventsByTime(left: DomainEvent, right: DomainEvent): number {
  if (left.occurredAt !== right.occurredAt) {
    return left.occurredAt.localeCompare(right.occurredAt);
  }
  return left.eventId.localeCompare(right.eventId);
}

function buildUnlockedIdsByOwner(events: DomainEvent[]) {
  const unlockedIdsByOwner: Record<string, string[]> = {};
  const unlockedSetsByOwner: Record<string, Set<string>> = {};

  for (const event of [...events].sort(compareEventsByTime)) {
    if (event.kind !== "unlock_granted") {
      continue;
    }
    const key = ownerKey(event);
    unlockedIdsByOwner[key] ??= [];
    unlockedSetsByOwner[key] ??= new Set<string>();
    if (unlockedSetsByOwner[key]!.has(event.unlockDefinitionId)) {
      continue;
    }
    unlockedIdsByOwner[key]!.push(event.unlockDefinitionId);
    unlockedSetsByOwner[key]!.add(event.unlockDefinitionId);
  }

  return {
    unlockedIdsByOwner,
    unlockedSetsByOwner,
  };
}

function deriveRecentActivity(
  events: DomainEvent[],
  openActionRequestIds: Set<string>,
  openTicketRequestIds: Set<string>,
  unlockDefinitions: readonly UnlockDefinition[],
): ActivityEntry[] {
  const voidedIds = new Set(
    events
      .filter((event) => event.kind === "action_voided")
      .map((event) => event.originalEventId),
  );
  const actionNameById = new Map(
    events.flatMap((event) =>
      event.kind === "action_logged"
        ? ([[event.eventId, event.snapshot.actionName]] as const)
        : [],
    ),
  );
  const unlockById = new Map(
    unlockDefinitions.map((unlock) => [unlock.id, unlock] as const),
  );

  return [...events]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .flatMap((event): ActivityEntry[] => {
      switch (event.kind) {
        case "action_logged":
          if (voidedIds.has(event.eventId)) {
            return [];
          }
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: event.snapshot.actionName,
              subtitle: `+${event.snapshot.pointsAwarded} ${event.snapshot.pointTypeName}`,
              kind: "action",
            },
          ];
        case "action_voided":
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: actionNameById.get(event.originalEventId) ?? "Action corrected",
              subtitle: `Voided: ${event.reason}`,
              kind: "correction",
            },
          ];
        case "ticket_purchase_requested":
          if (!openTicketRequestIds.has(event.eventId)) {
            return [];
          }
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: event.snapshot.ticketName,
              subtitle: "Ticket request",
              kind: "ticket_request",
            },
          ];
        case "ticket_purchased":
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: event.snapshot.ticketName,
              subtitle: `-${event.snapshot.costPoints} ${event.snapshot.pointTypeName}`,
              kind: "ticket_purchase",
            },
          ];
        case "quest_completed":
          return [
            {
              id: event.eventId,
              childId:
                event.ownerScopeType === "child"
                  ? event.ownerScopeId
                  : event.familyId,
              occurredAt: event.occurredAt,
              title: event.snapshot.questName,
              subtitle: "Quest complete",
              kind: "quest",
            },
          ];
        case "unlock_granted": {
          const unlock = unlockById.get(event.unlockDefinitionId) ?? null;
          return [
            {
              id: event.eventId,
              childId:
                event.ownerScopeType === "child"
                  ? event.ownerScopeId
                  : event.familyId,
              occurredAt: event.occurredAt,
              title: unlock?.name ?? "New unlock",
              subtitle: unlock?.narrativeCopy ?? event.unlockDefinitionId,
              kind: "unlock",
            },
          ];
        }
        case "parent_note_logged":
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: "Parent note",
              subtitle: event.noteText,
              kind: "note",
            },
          ];
        case "action_request_submitted":
          if (!openActionRequestIds.has(event.eventId)) {
            return [];
          }
          return [
            {
              id: event.eventId,
              childId: event.childId,
              occurredAt: event.occurredAt,
              title: event.actionName,
              subtitle: "Needs approval",
              kind: "action_request",
            },
          ];
        default:
          return [];
      }
    })
    .slice(0, 40);
}

export function buildFamilyProjection(input: FamilyProjectionInput): FamilyProjection {
  const activeActions = getActiveActionEvents(input.events);
  const balancesByChild = deriveBalances(
    activeActions,
    input.events,
    input.pointTypes,
  );
  const actionAvailabilityByChild = evaluateAvailabilityByChild(
    input.actionDefinitions.filter((definition) => definition.status === "active"),
    input.children,
    input.events,
    input.nowIso,
    input.family.timezone,
    (definition) => (event) =>
      event.kind === "action_logged" &&
      event.snapshot.actionDefinitionId === definition.id,
  );
  const ticketAvailabilityByChild = evaluateAvailabilityByChild(
    input.ticketDefinitions.filter((definition) => definition.status === "active"),
    input.children,
    input.events,
    input.nowIso,
    input.family.timezone,
    (definition) => (event) =>
      event.kind === "ticket_purchased" &&
      event.snapshot.ticketDefinitionId === definition.id,
  );

  const { unlockedIdsByOwner } = buildUnlockedIdsByOwner(input.events);
  const completedQuestEventByKey = new Map<
    string,
    Extract<DomainEvent, { kind: "quest_completed" }>
  >();
  const unlockByQuestCompletedEventId = new Map<
    string,
    Extract<DomainEvent, { kind: "unlock_granted" }>
  >();

  for (const event of [...input.events].sort(compareEventsByTime)) {
    if (event.kind === "quest_completed") {
      completedQuestEventByKey.set(
        `${event.ownerScopeType}:${event.ownerScopeId}:${event.snapshot.questId}`,
        event,
      );
      continue;
    }
    if (event.kind === "unlock_granted") {
      unlockByQuestCompletedEventId.set(event.questCompletedEventId, event);
    }
  }

  const familyChildIds = input.children.map((child) => child.id);
  const activeQuestProgress: QuestProgress[] = [];
  const questBookEntries: QuestBookEntry[] = [];
  const completionCandidates: CompletionCandidate[] = [];
  const unlockById = new Map(
    input.unlockDefinitions.map((unlock) => [unlock.id, unlock] as const),
  );

  const sortedQuests = [...input.quests].sort((left, right) => {
    const leftOwner = questOwnerKey(left);
    const rightOwner = questOwnerKey(right);
    if (leftOwner !== rightOwner) {
      return leftOwner.localeCompare(rightOwner);
    }
    if (left.position !== right.position) {
      return left.position - right.position;
    }
    return left.id.localeCompare(right.id);
  });

  for (const quest of sortedQuests) {
    const ownerScope: OwnerScope = {
      ownerScopeType: quest.ownerScopeType,
      ownerScopeId: quest.ownerScopeId,
    };
    const completionKey = `${ownerScope.ownerScopeType}:${ownerScope.ownerScopeId}:${quest.id}`;
    const completedEvent = completedQuestEventByKey.get(completionKey) ?? null;
    const grantedUnlockEvent =
      completedEvent !== null
        ? (unlockByQuestCompletedEventId.get(completedEvent.eventId) ?? null)
        : null;
    const pairedUnlockDefinitionId =
      grantedUnlockEvent?.unlockDefinitionId ?? quest.assignedUnlockDefinitionId;
    const pairedUnlockName =
      (pairedUnlockDefinitionId
        ? (unlockById.get(pairedUnlockDefinitionId)?.name ?? null)
        : null) ?? null;

    const matchingActions = filterQuestEvents(activeActions, ownerScope, familyChildIds);
    const currentValue =
      quest.state === "active"
        ? calculateQuestValue(quest, matchingActions)
        : quest.state === "completed"
          ? quest.templateParams.targetCount
          : 0;
    const targetValue = quest.templateParams.targetCount;
    const isCompleted = currentValue >= targetValue;
    const progressLabel = describeQuestProgress(
      quest,
      Math.min(currentValue, targetValue),
      input.pointTypes,
    );

    questBookEntries.push({
      questId: quest.id,
      ownerScopeType: ownerScope.ownerScopeType,
      ownerScopeId: ownerScope.ownerScopeId,
      queuePosition: quest.position,
      state: quest.state,
      questName: quest.name,
      currentValue: Math.min(currentValue, targetValue),
      targetValue,
      progressLabel,
      activatedAt: quest.activatedAt ?? null,
      completedAt: completedEvent?.occurredAt ?? null,
      unlockDefinitionId: pairedUnlockDefinitionId,
      unlockName: pairedUnlockName,
    });

    if (quest.state !== "active") {
      continue;
    }

    activeQuestProgress.push({
      questId: quest.id,
      ownerScopeType: ownerScope.ownerScopeType,
      ownerScopeId: ownerScope.ownerScopeId,
      currentValue,
      targetValue,
      isCompleted,
      activatedAt: quest.activatedAt ?? input.nowIso,
      questName: quest.name,
      challengeLabel: describeQuestChallenge(
        quest,
        input.pointTypes,
        input.actionDefinitions,
      ),
      progressLabel,
      unlockDefinitionId: pairedUnlockDefinitionId,
      unlockName: pairedUnlockName,
    });

    if (isCompleted && !completedQuestEventByKey.has(completionKey)) {
      completionCandidates.push({
        ownerScopeType: ownerScope.ownerScopeType,
        ownerScopeId: ownerScope.ownerScopeId,
        questId: quest.id,
        unlockDefinitionId: quest.assignedUnlockDefinitionId,
      });
    }
  }

  const openActionRequestIds = getOpenActionRequestIds(input.events);
  const openTicketRequestIds = getActiveTicketRequestIds(input.events);

  return {
    balancesByChild,
    actionAvailabilityByChild,
    ticketAvailabilityByChild,
    activeQuestProgress,
    questBookEntries,
    recentActivity: deriveRecentActivity(
      input.events,
      openActionRequestIds,
      openTicketRequestIds,
      input.unlockDefinitions,
    ),
    unlockedIdsByOwner,
    completionCandidates,
  };
}

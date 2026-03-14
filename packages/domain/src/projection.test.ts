import { describe, expect, it } from "vitest";

import { buildFamilyProjection } from "./projection";
import type {
  ActionDefinition,
  ChildProfile,
  DomainEvent,
  Family,
  PointType,
  QuestDefinition,
  QuestQueueEntry,
  TicketDefinition,
  UnlockDefinition,
} from "./schemas";

const family: Family = {
  id: "family_1",
  name: "Moon House",
  timezone: "America/Los_Angeles",
  activeConfigVersionId: "cfg_1",
  parentPinHash: "1234",
  createdAt: "2026-03-01T00:00:00.000Z",
};

const children: ChildProfile[] = [
  {
    id: "child_1",
    familyId: family.id,
    name: "Luna",
    colorHex: "#7CC6FE",
    avatarEmoji: "🌙",
    selectedCharacterId: "spark",
    createdAt: "2026-03-01T00:00:00.000Z",
    sortOrder: 0,
  },
];

const pointTypes: PointType[] = [
  {
    id: "pt_1",
    familyId: family.id,
    name: "Kindness",
    icon: "heart",
    status: "active",
    sortOrder: 0,
  },
];

const actionDefinitions: ActionDefinition[] = [
  {
    id: "action_1",
    familyId: family.id,
    name: "Brush teeth",
    pointTypeId: "pt_1",
    pointsAwarded: 10,
    categoryId: null,
    rateLimitPolicy: { type: "once_per_day" },
    status: "active",
    sortOrder: 0,
  },
];

const ticketDefinitions: TicketDefinition[] = [
  {
    id: "ticket_1",
    familyId: family.id,
    name: "Dessert",
    pointTypeId: "pt_1",
    costPoints: 15,
    categoryId: null,
    rateLimitPolicy: { type: "once_per_day" },
    status: "active",
    sortOrder: 0,
  },
];

const questDefinitions: QuestDefinition[] = [
  {
    id: "quest_1",
    familyId: family.id,
    name: "Sparkly streak",
    scopeType: "child",
    templateType: "action_count",
    templateParams: {
      actionDefinitionId: "action_1",
      pointTypeId: null,
      targetCount: 2,
      durationDays: null,
      startAt: null,
      endAt: null,
      retroactive: false,
    },
    sourceType: "parent_created",
    preferredTheme: "home",
    status: "active",
    sortOrder: 0,
  },
];

const queueEntries: QuestQueueEntry[] = [
  {
    id: "queue_1",
    familyId: family.id,
    ownerScopeType: "child",
    ownerScopeId: "child_1",
    questDefinitionId: "quest_1",
    assignedUnlockDefinitionId: "unlock_1",
    position: 0,
    activationRule: "manual",
    manualPriorityOverride: null,
    activatedAt: "2026-03-01T00:00:00.000Z",
    state: "active",
  },
];

const unlockDefinitions: UnlockDefinition[] = [
  {
    id: "unlock_1",
    name: "Garden lantern",
    ownerScopeType: "child",
    status: "active",
    sortOrder: 20,
    requiresUnlockIds: [],
    theme: "home",
    worldId: "home_base",
    objectIds: ["lantern"],
    narrativeCopy: "A warm lantern glows by the door.",
  },
  {
    id: "unlock_2",
    name: "Garden banner",
    ownerScopeType: "family_shared",
    status: "active",
    sortOrder: 10,
    requiresUnlockIds: ["unlock_1"],
    theme: "garden",
    worldId: "shared_garden",
    objectIds: ["garden_banner"],
    narrativeCopy: "A little banner waves in the garden.",
  },
  {
    id: "unlock_3",
    name: "Cloud boat",
    ownerScopeType: "child",
    status: "active",
    sortOrder: 30,
    requiresUnlockIds: ["unlock_1"],
    theme: "garden",
    worldId: "home_base",
    objectIds: ["cloud_boat"],
    narrativeCopy: "A cloud boat drifts over the child garden.",
  },
  {
    id: "unlock_4",
    name: "Garden ribbon",
    ownerScopeType: "family_shared",
    status: "active",
    sortOrder: 5,
    requiresUnlockIds: [],
    theme: "garden",
    worldId: "shared_garden",
    objectIds: ["garden_ribbon"],
    narrativeCopy: "A soft ribbon flutters near the fountain.",
  },
  {
    id: "unlock_5",
    name: "Music box",
    ownerScopeType: "child",
    status: "active",
    sortOrder: 40,
    requiresUnlockIds: ["unlock_1"],
    theme: "home",
    worldId: "home_base",
    objectIds: ["music_box"],
    narrativeCopy: "A tiny music box starts to sing.",
  },
  {
    id: "unlock_6",
    name: "Cloud boat",
    ownerScopeType: "family_shared",
    status: "active",
    sortOrder: 10,
    requiresUnlockIds: [],
    theme: "garden",
    worldId: "shared_garden",
    objectIds: ["cloud_boat"],
    narrativeCopy: "A cloud boat drifts into the shared garden.",
  },
  {
    id: "unlock_7",
    name: "Firefly jar",
    ownerScopeType: "child",
    status: "active",
    sortOrder: 50,
    requiresUnlockIds: ["unlock_1"],
    theme: "home",
    worldId: "home_base",
    objectIds: ["firefly_jar"],
    narrativeCopy: "A glowing jar of fireflies appears.",
  },
];

function makeEvents(): DomainEvent[] {
  return [
    {
      kind: "action_logged",
      eventId: "event_1",
      familyId: family.id,
      childId: "child_1",
      occurredAt: "2026-03-02T15:00:00.000Z",
      localDate: "2026-03-02",
      idempotencyKey: "action-1",
      source: "parent_quick_add",
      actorMembershipId: "membership_1",
      snapshot: {
        actionDefinitionId: "action_1",
        actionName: "Brush teeth",
        pointTypeId: "pt_1",
        pointTypeName: "Kindness",
        pointsAwarded: 10,
        categoryId: null,
      },
    },
    {
      kind: "action_logged",
      eventId: "event_2",
      familyId: family.id,
      childId: "child_1",
      occurredAt: "2026-03-03T15:00:00.000Z",
      localDate: "2026-03-03",
      idempotencyKey: "action-2",
      source: "parent_quick_add",
      actorMembershipId: "membership_1",
      snapshot: {
        actionDefinitionId: "action_1",
        actionName: "Brush teeth",
        pointTypeId: "pt_1",
        pointTypeName: "Kindness",
        pointsAwarded: 10,
        categoryId: null,
      },
    },
    {
      kind: "ticket_purchase_requested",
      eventId: "ticket_request_1",
      familyId: family.id,
      childId: "child_1",
      occurredAt: "2026-03-03T16:00:00.000Z",
      snapshot: {
        ticketDefinitionId: "ticket_1",
        ticketName: "Dessert",
        pointTypeId: "pt_1",
        pointTypeName: "Kindness",
        costPoints: 15,
      },
    },
  ];
}

describe("buildFamilyProjection", () => {
  it("derives balances, availability, open requests, and quest completions", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      questDefinitions,
      questQueueEntries: queueEntries,
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T18:00:00.000Z",
    });

    expect(projection.balancesByChild.child_1.pt_1).toBe(20);
    expect(projection.actionAvailabilityByChild.child_1.action_1.allowed).toBe(false);
    expect(projection.ticketAvailabilityByChild.child_1.ticket_1.allowed).toBe(true);
    expect(projection.activeQuestProgress[0]).toMatchObject({
      currentValue: 2,
      targetValue: 2,
      isCompleted: true,
    });
    expect(projection.completionCandidates[0]).toMatchObject({
      questDefinitionId: "quest_1",
      unlockDefinitionId: "unlock_1",
    });
    expect(projection.recentActivity[0]).toMatchObject({
      kind: "ticket_request",
      title: "Dessert",
    });
  });

  it("shows voided actions as corrections instead of active point awards", () => {
    const events: DomainEvent[] = [
      ...makeEvents(),
      {
        kind: "action_voided",
        eventId: "event_3",
        familyId: family.id,
        childId: "child_1",
        occurredAt: "2026-03-03T17:00:00.000Z",
        originalEventId: "event_2",
        reason: "Parent correction",
        actorMembershipId: "membership_1",
      },
    ];

    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      questDefinitions,
      questQueueEntries: queueEntries,
      events,
      unlockDefinitions,
      nowIso: "2026-03-03T18:00:00.000Z",
    });

    expect(projection.balancesByChild.child_1.pt_1).toBe(10);
    expect(
      projection.recentActivity.find((entry) => entry.kind === "action" && entry.id === "event_2"),
    ).toBeUndefined();
    expect(projection.recentActivity.find((entry) => entry.id === "event_3")).toMatchObject({
      kind: "correction",
      title: "Brush teeth",
      subtitle: "Voided: Parent correction",
    });
  });

  it("builds quest book entries for queued, completed, and canceled quests", () => {
    const expandedQuestDefinitions: QuestDefinition[] = [
      ...questDefinitions,
      {
        ...questDefinitions[0]!,
        id: "quest_2",
        name: "Garden parade",
        preferredTheme: "garden",
        sortOrder: 1,
      },
      {
        ...questDefinitions[0]!,
        id: "quest_3",
        name: "Cloud parade",
        preferredTheme: "garden",
        sortOrder: 2,
      },
      {
        ...questDefinitions[0]!,
        id: "quest_4",
        name: "Big tidy",
        preferredTheme: "home",
        sortOrder: 3,
      },
    ];
    const expandedQueueEntries: QuestQueueEntry[] = [
      ...queueEntries,
      {
        ...queueEntries[0]!,
        id: "queue_2",
        questDefinitionId: "quest_2",
        assignedUnlockDefinitionId: "unlock_3",
        position: 1,
        activatedAt: null,
        state: "queued",
      },
      {
        ...queueEntries[0]!,
        id: "queue_3",
        questDefinitionId: "quest_3",
        assignedUnlockDefinitionId: "unlock_5",
        position: 2,
        activatedAt: "2026-03-02T00:00:00.000Z",
        state: "completed",
      },
      {
        ...queueEntries[0]!,
        id: "queue_4",
        questDefinitionId: "quest_4",
        assignedUnlockDefinitionId: "unlock_7",
        position: 3,
        activatedAt: null,
        state: "canceled",
      },
    ];
    const events: DomainEvent[] = [
      ...makeEvents(),
      {
        kind: "quest_completed",
        eventId: "event_quest_3_completed",
        familyId: family.id,
        ownerScopeType: "child",
        ownerScopeId: "child_1",
        occurredAt: "2026-03-04T09:00:00.000Z",
        snapshot: {
          questDefinitionId: "quest_3",
          questName: "Cloud parade",
          scopeType: "child",
        },
      },
      {
        kind: "unlock_granted",
        eventId: "event_unlock_3",
        familyId: family.id,
        ownerScopeType: "child",
        ownerScopeId: "child_1",
        occurredAt: "2026-03-04T09:00:01.000Z",
        unlockDefinitionId: "unlock_5",
        questCompletedEventId: "event_quest_3_completed",
      },
    ];

    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      questDefinitions: expandedQuestDefinitions,
      questQueueEntries: expandedQueueEntries,
      events,
      unlockDefinitions,
      nowIso: "2026-03-04T12:00:00.000Z",
    });

    expect(
      projection.questBookEntries.map((entry) => ({
        questDefinitionId: entry.questDefinitionId,
        state: entry.state,
      })),
    ).toEqual([
      { questDefinitionId: "quest_1", state: "active" },
      { questDefinitionId: "quest_2", state: "queued" },
      { questDefinitionId: "quest_3", state: "completed" },
      { questDefinitionId: "quest_4", state: "canceled" },
    ]);
    expect(
      projection.questBookEntries.find((entry) => entry.questDefinitionId === "quest_2"),
    ).toMatchObject({
      state: "queued",
      progressLabel: "0/2 done",
      unlockDefinitionId: "unlock_3",
      unlockName: "Cloud boat",
    });
    expect(
      projection.questBookEntries.find((entry) => entry.questDefinitionId === "quest_3"),
    ).toMatchObject({
      state: "completed",
      completedAt: "2026-03-04T09:00:00.000Z",
      unlockDefinitionId: "unlock_5",
      unlockName: "Music box",
    });
    expect(
      projection.questBookEntries.find((entry) => entry.questDefinitionId === "quest_4"),
    ).toMatchObject({
      state: "canceled",
      completedAt: null,
      unlockDefinitionId: "unlock_7",
      unlockName: "Firefly jar",
    });
  });

  it("uses the queue entry's paired unlock for family quests", () => {
    const familyQuest: QuestDefinition = {
      ...questDefinitions[0]!,
      id: "quest_family_small",
      name: "Garden helping hands",
      scopeType: "family_shared",
      preferredTheme: "garden",
      sortOrder: 1,
    };
    const familyQueueEntry: QuestQueueEntry = {
      ...queueEntries[0]!,
      id: "queue_family_small",
      ownerScopeType: "family_shared",
      ownerScopeId: family.id,
      questDefinitionId: familyQuest.id,
      assignedUnlockDefinitionId: "unlock_4",
      position: 0,
      state: "active",
    };
    const events: DomainEvent[] = [
      {
        kind: "action_logged",
        eventId: "family_event_1",
        familyId: family.id,
        childId: "child_1",
        occurredAt: "2026-03-02T15:00:00.000Z",
        localDate: "2026-03-02",
        idempotencyKey: "family-action-1",
        source: "parent_quick_add",
        actorMembershipId: "membership_1",
        snapshot: {
          actionDefinitionId: "action_1",
          actionName: "Brush teeth",
          pointTypeId: "pt_1",
          pointTypeName: "Kindness",
          pointsAwarded: 10,
          categoryId: null,
        },
      },
      {
        kind: "action_logged",
        eventId: "family_event_2",
        familyId: family.id,
        childId: "child_1",
        occurredAt: "2026-03-03T15:00:00.000Z",
        localDate: "2026-03-03",
        idempotencyKey: "family-action-2",
        source: "parent_quick_add",
        actorMembershipId: "membership_1",
        snapshot: {
          actionDefinitionId: "action_1",
          actionName: "Brush teeth",
          pointTypeId: "pt_1",
          pointTypeName: "Kindness",
          pointsAwarded: 10,
          categoryId: null,
        },
      },
    ];

    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      questDefinitions: [...questDefinitions, familyQuest],
      questQueueEntries: [familyQueueEntry],
      events,
      unlockDefinitions,
      nowIso: "2026-03-03T18:00:00.000Z",
    });

    expect(projection.completionCandidates[0]).toMatchObject({
      ownerScopeType: "family_shared",
      ownerScopeId: family.id,
      questDefinitionId: "quest_family_small",
      unlockDefinitionId: "unlock_4",
    });
  });

  it("allows the same quest definition to pair differently for different child queues", () => {
    const secondChild: ChildProfile = {
      ...children[0]!,
      id: "child_2",
      name: "Sol",
      sortOrder: 1,
    };
    const childQueueEntries: QuestQueueEntry[] = [
      {
        ...queueEntries[0]!,
        id: "queue_child_1",
        ownerScopeId: "child_1",
        assignedUnlockDefinitionId: "unlock_1",
      },
      {
        ...queueEntries[0]!,
        id: "queue_child_2",
        ownerScopeId: "child_2",
        assignedUnlockDefinitionId: "unlock_3",
      },
    ];
    const projection = buildFamilyProjection({
      family,
      children: [...children, secondChild],
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      questDefinitions,
      questQueueEntries: childQueueEntries,
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T18:00:00.000Z",
    });

    expect(
      projection.questBookEntries.map((entry) => ({
        ownerScopeId: entry.ownerScopeId,
        unlockDefinitionId: entry.unlockDefinitionId,
      })),
    ).toEqual([
      { ownerScopeId: "child_1", unlockDefinitionId: "unlock_1" },
      { ownerScopeId: "child_2", unlockDefinitionId: "unlock_3" },
    ]);
  });
});

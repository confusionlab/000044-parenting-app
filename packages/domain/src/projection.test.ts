import { describe, expect, it } from "vitest";

import { buildFamilyProjection } from "./projection";
import type {
  ActionDefinition,
  ChildProfile,
  DomainEvent,
  Family,
  PointType,
  Quest,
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
    characterDisplayName: "Spark",
    createdAt: "2026-03-01T00:00:00.000Z",
    sortOrder: 0,
  },
  {
    id: "child_2",
    familyId: family.id,
    name: "Nova",
    colorHex: "#FFB38A",
    avatarEmoji: "🌞",
    selectedCharacterId: "spark",
    characterDisplayName: "Spark",
    createdAt: "2026-03-01T00:00:00.000Z",
    sortOrder: 1,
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
];

function makeQuest(overrides: Partial<Quest> & Pick<Quest, "id">): Quest {
  const { id, ...rest } = overrides;
  return {
    id,
    familyId: family.id,
    ownerScopeType: "child",
    ownerScopeId: "child_1",
    name: "Sparkly streak",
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
    assignedUnlockDefinitionId: "unlock_1",
    position: 0,
    createdAt: "2026-03-01T00:00:00.000Z",
    activatedAt: "2026-03-01T00:00:00.000Z",
    state: "active",
    ...rest,
  };
}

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
  ];
}

describe("buildFamilyProjection", () => {
  it("tracks active quest progress and completion candidates from merged quests", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [makeQuest({ id: "quest_1" })],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
    });

    expect(projection.activeQuestProgress[0]).toMatchObject({
      questId: "quest_1",
      questName: "Sparkly streak",
      challengeLabel: "Do Brush teeth 2 times.",
      currentValue: 2,
      targetValue: 2,
      unlockDefinitionId: "unlock_1",
      unlockName: "Garden lantern",
    });
    expect(projection.completionCandidates).toEqual([
      {
        ownerScopeType: "child",
        ownerScopeId: "child_1",
        questId: "quest_1",
        unlockDefinitionId: "unlock_1",
      },
    ]);
  });

  it("builds the quest book from concrete quest state and completion history", () => {
    const quests: Quest[] = [
      makeQuest({ id: "quest_active", state: "active", position: 0 }),
      makeQuest({
        id: "quest_queued",
        state: "queued",
        position: 1,
        assignedUnlockDefinitionId: "unlock_3",
        preferredTheme: "garden",
        activatedAt: null,
      }),
      makeQuest({
        id: "quest_completed",
        state: "completed",
        position: 2,
        assignedUnlockDefinitionId: "unlock_5",
      }),
      makeQuest({
        id: "quest_canceled",
        state: "canceled",
        position: 3,
        assignedUnlockDefinitionId: "unlock_5",
        activatedAt: null,
      }),
    ];
    const events: DomainEvent[] = [
      ...makeEvents(),
      {
        kind: "quest_completed",
        eventId: "quest-complete-1",
        familyId: family.id,
        ownerScopeType: "child",
        ownerScopeId: "child_1",
        occurredAt: "2026-03-04T10:00:00.000Z",
        snapshot: {
          questId: "quest_completed",
          questName: "Sparkly streak",
          ownerScopeType: "child",
        },
      },
      {
        kind: "unlock_granted",
        eventId: "unlock-grant-1",
        familyId: family.id,
        ownerScopeType: "child",
        ownerScopeId: "child_1",
        occurredAt: "2026-03-04T10:00:01.000Z",
        unlockDefinitionId: "unlock_5",
        questCompletedEventId: "quest-complete-1",
      },
    ];

    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests,
      events,
      unlockDefinitions,
      nowIso: "2026-03-04T11:00:00.000Z",
    });

    expect(
      projection.questBookEntries.map((entry) => ({
        questId: entry.questId,
        state: entry.state,
      })),
    ).toEqual([
      { questId: "quest_active", state: "active" },
      { questId: "quest_queued", state: "queued" },
      { questId: "quest_completed", state: "completed" },
      { questId: "quest_canceled", state: "canceled" },
    ]);
    expect(
      projection.questBookEntries.find((entry) => entry.questId === "quest_completed"),
    ).toMatchObject({
      completedAt: "2026-03-04T10:00:00.000Z",
      unlockDefinitionId: "unlock_5",
      unlockName: "Music box",
    });
  });

  it("supports family-shared quests in the merged model", () => {
    const quest = makeQuest({
      id: "quest_family",
      ownerScopeType: "family_shared",
      ownerScopeId: family.id,
      name: "Cook together",
      templateType: "co_action_count",
      templateParams: {
        actionDefinitionId: "action_1",
        pointTypeId: null,
        targetCount: 3,
        durationDays: null,
        startAt: null,
        endAt: null,
        retroactive: false,
      },
      preferredTheme: "garden",
      assignedUnlockDefinitionId: "unlock_4",
    });

    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [quest],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
    });

    expect(projection.activeQuestProgress[0]).toMatchObject({
      questId: "quest_family",
      ownerScopeType: "family_shared",
      ownerScopeId: family.id,
      challengeLabel: "Do Brush teeth together 3 times.",
      unlockDefinitionId: "unlock_4",
      unlockName: "Garden ribbon",
    });
  });

  it("derives active quest progress from logged history after activation time", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [
        makeQuest({
          id: "quest_after_activation",
          activatedAt: "2026-03-03T00:00:00.000Z",
        }),
      ],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
    });

    expect(projection.activeQuestProgress[0]).toMatchObject({
      questId: "quest_after_activation",
      currentValue: 1,
      targetValue: 2,
      progressLabel: "1/2 done",
    });
  });

  it("can derive retroactive quest progress from earlier logged history", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [
        makeQuest({
          id: "quest_retroactive",
          activatedAt: "2026-03-03T00:00:00.000Z",
          templateParams: {
            actionDefinitionId: "action_1",
            pointTypeId: null,
            targetCount: 2,
            durationDays: null,
            startAt: null,
            endAt: null,
            retroactive: true,
          },
        }),
      ],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
    });

    expect(projection.activeQuestProgress[0]).toMatchObject({
      questId: "quest_retroactive",
      currentValue: 2,
      targetValue: 2,
      progressLabel: "2/2 done",
    });
  });

  it("derives point-total quests from logged point awards inside the quest window", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [
        makeQuest({
          id: "quest_points_window",
          templateType: "point_total_by_type",
          templateParams: {
            actionDefinitionId: null,
            pointTypeId: "pt_1",
            targetCount: 15,
            durationDays: null,
            startAt: "2026-03-03T00:00:00.000Z",
            endAt: null,
            retroactive: true,
          },
        }),
      ],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
    });

    expect(projection.activeQuestProgress[0]).toMatchObject({
      questId: "quest_points_window",
      currentValue: 10,
      targetValue: 15,
      challengeLabel: "Earn 15 Kindness points.",
      progressLabel: "10/15 Kindness",
    });
  });

  it("allows the same authored quest content to pair differently per child", () => {
    const projection = buildFamilyProjection({
      family,
      children,
      pointTypes,
      actionDefinitions,
      ticketDefinitions,
      quests: [
        makeQuest({
          id: "quest_child_1",
          ownerScopeId: "child_1",
          assignedUnlockDefinitionId: "unlock_1",
          position: 0,
        }),
        makeQuest({
          id: "quest_child_2",
          ownerScopeId: "child_2",
          assignedUnlockDefinitionId: "unlock_3",
          preferredTheme: "garden",
          position: 0,
        }),
      ],
      events: makeEvents(),
      unlockDefinitions,
      nowIso: "2026-03-03T16:00:00.000Z",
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

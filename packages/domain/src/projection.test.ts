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
    scale: "small",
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
    sizeClass: "small",
    theme: "home",
    worldId: "home_base",
    objectId: "lantern",
    narrativeCopy: "A warm lantern glows by the door.",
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
});

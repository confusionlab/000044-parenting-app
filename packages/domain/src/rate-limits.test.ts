import { describe, expect, it } from "vitest";

import { evaluateRateLimit } from "./rate-limits";
import type { DomainEvent } from "./schemas";

function makeActionEvent(
  occurredAt: string,
): Extract<DomainEvent, { kind: "action_logged" }> {
  return {
    kind: "action_logged",
    eventId: `evt_${occurredAt}`,
    familyId: "family_1",
    childId: "child_1",
    occurredAt,
    localDate: "2026-03-18",
    idempotencyKey: `idem_${occurredAt}`,
    source: "parent_quick_add",
    actorMembershipId: "membership_1",
    snapshot: {
      actionDefinitionId: "action_1",
      actionName: "Brush teeth",
      pointTypeId: "points_star",
      pointTypeName: "Stars",
      pointsAwarded: 1,
      categoryId: null,
    },
  };
}

describe("evaluateRateLimit", () => {
  it("returns the next local midnight for once-per-day limits", () => {
    const result = evaluateRateLimit(
      { type: "once_per_day" },
      [makeActionEvent("2026-03-18T03:00:00.000Z")],
      "2026-03-18T14:30:00.000Z",
      "Asia/Seoul",
    );

    expect(result).toEqual({
      allowed: false,
      nextAvailableAt: "2026-03-18T15:00:00.000Z",
      windowUsage: 1,
    });
  });

  it("uses the family's local week boundary instead of the UTC week boundary", () => {
    const result = evaluateRateLimit(
      { type: "once_per_week" },
      [makeActionEvent("2026-03-16T06:30:00.000Z")],
      "2026-03-16T08:30:00.000Z",
      "America/Los_Angeles",
    );

    expect(result).toEqual({
      allowed: true,
      nextAvailableAt: null,
      windowUsage: 0,
    });
  });

  it("returns the next local Monday midnight for once-per-week limits", () => {
    const result = evaluateRateLimit(
      { type: "once_per_week" },
      [makeActionEvent("2026-03-17T01:00:00.000Z")],
      "2026-03-18T03:00:00.000Z",
      "Asia/Seoul",
    );

    expect(result).toEqual({
      allowed: false,
      nextAvailableAt: "2026-03-22T15:00:00.000Z",
      windowUsage: 1,
    });
  });
});

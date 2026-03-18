import { describe, expect, it } from "vitest";

import {
  assertCompletionCandidatesHaveUnlocks,
  getActionRequestStatus,
  getTicketRequestStatus,
} from "./events";

describe("assertCompletionCandidatesHaveUnlocks", () => {
  it("allows completion candidates that resolved to concrete unlocks", () => {
    expect(() =>
      assertCompletionCandidatesHaveUnlocks([
        {
          ownerScopeType: "child",
          ownerScopeId: "child_1",
          questId: "quest_1",
          unlockDefinitionId: "unlock_1",
        },
      ]),
    ).not.toThrow();
  });

  it("throws before materialization when a completed quest has no eligible unlock", () => {
    expect(() =>
      assertCompletionCandidatesHaveUnlocks([
        {
          ownerScopeType: "family_shared",
          ownerScopeId: "family_1",
          questId: "quest_missing_unlock",
          unlockDefinitionId: null,
        },
      ]),
    ).toThrow(
      'Quest "quest_missing_unlock" for family_shared:family_1 completed without an eligible unlock. Add an active unlock for that scope before materializing progression.',
    );
  });
});

describe("request status helpers", () => {
  it("treats an approved action request as idempotently approved", () => {
    expect(
      getActionRequestStatus(
        [
          {
            kind: "action_request_resolved",
            eventId: "evt_2",
            familyId: "family_1",
            childId: "child_1",
            occurredAt: "2026-03-18T00:00:00.000Z",
            requestEventId: "request_1",
            resolution: "approved",
            actorMembershipId: "membership_1",
            rejectionReason: null,
          },
        ],
        "request_1",
      ),
    ).toBe("approved");
  });

  it("treats a purchased ticket request as closed", () => {
    expect(
      getTicketRequestStatus(
        [
          {
            kind: "ticket_purchased",
            eventId: "evt_3",
            familyId: "family_1",
            childId: "child_1",
            occurredAt: "2026-03-18T00:00:00.000Z",
            requestEventId: "request_2",
            actorMembershipId: "membership_1",
            snapshot: {
              ticketDefinitionId: "ticket_1",
              ticketName: "Dessert",
              pointTypeId: "points_star",
              pointTypeName: "Stars",
              costPoints: 10,
            },
          },
        ],
        "request_2",
      ),
    ).toBe("purchased");
  });
});

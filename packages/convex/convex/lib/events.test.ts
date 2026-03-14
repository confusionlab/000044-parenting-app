import { describe, expect, it } from "vitest";

import { assertCompletionCandidatesHaveUnlocks } from "./events";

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

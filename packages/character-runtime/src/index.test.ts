import { describe, expect, it } from "vitest";

import type { ScriptPackDefinition } from "@repo/game-world-schema";

import { prepareCharacterMessage } from "./index";

const scriptPack: ScriptPackDefinition = {
  id: "spark",
  characterId: "spark",
  blocksByOccasion: {
    daily_open: [
      {
        type: "literal_pool",
        id: "hello",
        lines: [
          { text: "Hi there.", weight: 1 },
          { text: "Hello star.", weight: 1 },
        ],
        conditions: [{ type: "always" }],
      },
      {
        type: "template_line",
        id: "quests",
        template: "You have {{activeQuestCount}} quests today.",
        conditions: [{ type: "always" }],
      },
      {
        type: "live_stat_block",
        id: "points",
        parts: [
          { type: "text", text: "You earned " },
          { type: "live_value", key: "featured_point_amount_today" },
          { type: "text", text: " " },
          { type: "live_value", key: "featured_point_type_name_today" },
          { type: "text", text: " today." },
        ],
        conditions: [{ type: "always" }],
      },
      {
        type: "llm_block",
        id: "note",
        promptHint: "Be warm",
        maxSentences: 1,
        conditions: [{ type: "has_parent_note" }],
      },
    ],
  },
};

describe("prepareCharacterMessage", () => {
  it("assembles authored and contextual lines", async () => {
    const message = await prepareCharacterMessage({
      scriptPack,
      context: {
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        reason: "daily_open",
        generatedAt: "2026-03-05T00:00:00.000Z",
        activeQuestCount: 3,
        recentPoints: 20,
        recentActionNames: ["Brush teeth"],
        recentUnlockName: null,
        latestParentNote: "You were kind today.",
        isRepeatOpen: false,
      },
    });

    expect(message.lines.some((line) => line.text.includes("3 quests"))).toBe(true);
    expect(message.lines.some((line) => line.text.includes("You were kind today."))).toBe(true);
    expect(message.lines.find((line) => line.id === "points")?.parts).toEqual([
      { type: "text", text: "You earned " },
      { type: "live_value", key: "featured_point_amount_today" },
      { type: "text", text: " " },
      { type: "live_value", key: "featured_point_type_name_today" },
      { type: "text", text: " today." },
    ]);
  });
});

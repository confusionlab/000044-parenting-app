import { describe, expect, it } from "vitest";

import type {
  MainCharacterScriptDefinition,
  PrefabInteractionScriptDefinition,
} from "@repo/game-world-schema";

import {
  continueScriptRun,
  interpolateScriptText,
  resolveScriptRun,
  startScriptRun,
} from "./index";

const appOpenScript: MainCharacterScriptDefinition = {
  id: "main_character_app_open",
  occasion: "app_open",
  entryBeatId: "open_intro",
  beats: [
    {
      id: "open_intro",
      type: "line",
      text: "Hi {{childName}}. {{characterName}} is here.",
      nextBeatId: "open_branch",
    },
    {
      id: "open_branch",
      type: "branch",
      mode: "condition",
      routes: [
        {
          id: "quests_route",
          condition: { type: "has_active_quests" },
          nextBeatId: "quest_line",
        },
        {
          id: "default_route",
          condition: { type: "always" },
          nextBeatId: "default_line",
        },
      ],
    },
    {
      id: "quest_line",
      type: "ai_line",
      prompt: "Write one short line about {{activeQuestCount}} quests.",
      fallbackText: "You have {{activeQuestCount}} cozy quests waiting.",
      skipOnFailure: false,
      nextBeatId: "wrap",
    },
    {
      id: "default_line",
      type: "line",
      text: "Your world is ready.",
      nextBeatId: "wrap",
    },
    {
      id: "wrap",
      type: "line",
      text: "Let’s play.",
      nextBeatId: null,
    },
  ],
};

const characterTapScript: MainCharacterScriptDefinition = {
  id: "main_character_character_tap",
  occasion: "character_tap",
  entryBeatId: "tap_intro",
  beats: [
    {
      id: "tap_intro",
      type: "branch",
      mode: "random",
      routes: [
        { id: "a", weight: 2, nextBeatId: "tap_line_a" },
        { id: "b", weight: 1, nextBeatId: "tap_line_b" },
      ],
    },
    {
      id: "tap_line_a",
      type: "line",
      text: "Tap adventure A.",
      nextBeatId: null,
    },
    {
      id: "tap_line_b",
      type: "line",
      text: "Tap adventure B.",
      nextBeatId: null,
    },
  ],
};

const prefabScript: PrefabInteractionScriptDefinition = {
  entryBeatId: "inspect",
  beats: [
    {
      id: "inspect",
      type: "line",
      text: "{{characterName}} says this {{prefabId}} looks fun.",
      nextBeatId: null,
    },
  ],
};

describe("character runtime", () => {
  it("interpolates variables across authored text", () => {
    expect(
      interpolateScriptText("Hi {{childName}} from {{characterName}}.", {
        version: "v1",
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        selectedCharacterId: "spark",
        characterVariables: {
          characterName: "Spark",
        },
        worldId: "home_base",
        prefabId: null,
        occasion: "app_open",
        activeQuestCount: 2,
        hasAnyPointsToday: true,
        totalPointsToday: 12,
        pointsBreakdownToday: "12 stars",
        latestActionName: "Brush teeth",
        recentActionNames: ["Brush teeth"],
        recentUnlockName: null,
      }),
    ).toBe("Hi Luna from Spark.");
  });

  it("resolves a full occasion run with branching, ai, and convergence", async () => {
    const run = await resolveScriptRun({
      runId: "run_1",
      generatedAt: "2026-03-14T00:00:00.000Z",
      script: appOpenScript,
      context: {
        version: "v1",
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        selectedCharacterId: "spark",
        characterVariables: {
          characterName: "Spark",
        },
        worldId: "home_base",
        prefabId: null,
        occasion: "app_open",
        activeQuestCount: 3,
        hasAnyPointsToday: true,
        totalPointsToday: 18,
        pointsBreakdownToday: "18 stars",
        latestActionName: "Brush teeth",
        recentActionNames: ["Brush teeth"],
        recentUnlockName: "Moon gate",
      },
      llmHandler: async ({ prompt }) => `AI:${prompt}`,
    });

    expect(run?.lines.map((line) => line.text)).toEqual([
      "Hi Luna. Spark is here.",
      "AI:Write one short line about 3 quests.",
      "Let’s play.",
    ]);
    expect(run?.trace.map((entry) => entry.beatId)).toEqual([
      "open_intro",
      "open_branch",
      "quest_line",
      "wrap",
    ]);
    expect(run?.trace[1]?.selectedRouteId).toBe("quests_route");
  });

  it("supports prefab interaction scripts through the main character", async () => {
    const run = await resolveScriptRun({
      runId: "run_2",
      generatedAt: "2026-03-14T00:00:00.000Z",
      script: prefabScript,
      context: {
        version: "v1",
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        selectedCharacterId: "moss",
        characterVariables: {
          characterName: "Moss",
        },
        worldId: "home_base",
        prefabId: "music_box",
        occasion: "prefab_interaction",
        activeQuestCount: 0,
        hasAnyPointsToday: false,
        totalPointsToday: 0,
        pointsBreakdownToday: "0 points",
        latestActionName: null,
        recentActionNames: [],
        recentUnlockName: null,
      },
    });

    expect(run?.lines).toEqual([
      {
        beatId: "inspect",
        text: "Moss says this music_box looks fun.",
        source: "line",
      },
    ]);
  });

  it("supports deterministic random branching in tests", async () => {
    const run = await resolveScriptRun({
      runId: "run_3",
      generatedAt: "2026-03-14T00:00:00.000Z",
      script: characterTapScript,
      context: {
        version: "v1",
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        selectedCharacterId: "spark",
        characterVariables: {
          characterName: "Spark",
        },
        worldId: "home_base",
        prefabId: null,
        occasion: "character_tap",
        activeQuestCount: 0,
        hasAnyPointsToday: false,
        totalPointsToday: 0,
        pointsBreakdownToday: "0 points",
        latestActionName: null,
        recentActionNames: [],
        recentUnlockName: null,
      },
      randomNumber: () => 0.9,
    });

    expect(run?.lines[0]?.text).toBe("Tap adventure B.");
  });

  it("can pause on ai beats and resume the same run later", () => {
    const initial = startScriptRun({
      runId: "run_stepwise",
      generatedAt: "2026-03-14T00:00:00.000Z",
      script: appOpenScript,
      context: {
        version: "v1",
        familyId: "family_1",
        childId: "child_1",
        childName: "Luna",
        selectedCharacterId: "spark",
        characterVariables: {
          characterName: "Spark",
        },
        worldId: "home_base",
        prefabId: null,
        occasion: "app_open",
        activeQuestCount: 3,
        hasAnyPointsToday: true,
        totalPointsToday: 18,
        pointsBreakdownToday: "18 stars",
        latestActionName: "Brush teeth",
        recentActionNames: ["Brush teeth"],
        recentUnlockName: "Moon gate",
      },
    });

    expect(initial?.status).toBe("pending_ai");
    if (!initial || initial.status !== "pending_ai") {
      throw new Error("Expected the run to pause on an ai beat.");
    }

    expect(initial.runState.lines.map((line) => line.text)).toEqual([
      "Hi Luna. Spark is here.",
    ]);
    expect(initial.prompt).toBe("Write one short line about 3 quests.");

    const resumed = continueScriptRun(initial.runState, {
      aiText: "AI resumed line",
    });

    expect(resumed.status).toBe("completed");
    if (resumed.status !== "completed") {
      throw new Error("Expected the resumed run to complete.");
    }

    expect(resumed.run.lines.map((line) => line.text)).toEqual([
      "Hi Luna. Spark is here.",
      "AI resumed line",
      "Let’s play.",
    ]);
  });
});

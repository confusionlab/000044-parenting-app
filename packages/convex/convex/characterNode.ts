"use node";

import type { MainCharacterScriptOccasion } from "@repo/game-world-schema";
import { action } from "./_generated/server";
import { v } from "convex/values";

import { api } from "./_generated/api";

type ScriptContext = {
  version: "v1";
  familyId: string;
  childId: string;
  childName: string;
  selectedCharacterId: string;
  characterVariables: Record<string, string>;
  worldId: string | null;
  prefabId: string | null;
  occasion: MainCharacterScriptOccasion | "prefab_interaction";
  activeQuestCount: number;
  hasAnyPointsToday: boolean;
  totalPointsToday: number;
  pointsBreakdownToday: string;
  latestActionName: string | null;
  recentActionNames: string[];
  recentUnlockName: string | null;
};

async function generateAiLine(
  prompt: string,
  context: ScriptContext,
): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return null;
  }

  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL ?? "openai/gpt-4.1-mini",
        messages: [
          {
            role: "system",
            content:
              "You write one short child-safe line for a main character in a parenting game. Stay grounded in the supplied context. No markdown.",
          },
          {
            role: "user",
            content: [
              `Prompt recipe: ${prompt}`,
              `Child name: ${context.childName}`,
              `Character name: ${context.characterVariables.characterName ?? context.selectedCharacterId}`,
              `World id: ${context.worldId ?? "none"}`,
              `Prefab id: ${context.prefabId ?? "none"}`,
              `Latest action: ${context.latestActionName ?? "none"}`,
              `Recent actions: ${context.recentActionNames.join(", ") || "none"}`,
              `Recent unlock: ${context.recentUnlockName ?? "none"}`,
              `Total points today: ${context.totalPointsToday}`,
              `Points breakdown today: ${context.pointsBreakdownToday}`,
              `Active quest count: ${context.activeQuestCount}`,
            ].join("\n"),
          },
        ],
      }),
    },
  );
  if (!response.ok) {
    return null;
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content?.trim() ?? null;
}

export const generateAiBeatLine = action({
  args: {
    familyId: v.string(),
    prompt: v.string(),
    context: v.object({
      version: v.literal("v1"),
      familyId: v.string(),
      childId: v.string(),
      childName: v.string(),
      selectedCharacterId: v.string(),
      characterVariables: v.record(v.string(), v.string()),
      worldId: v.union(v.string(), v.null()),
      prefabId: v.union(v.string(), v.null()),
      occasion: v.union(
        v.literal("app_open"),
        v.literal("character_tap"),
        v.literal("prefab_interaction"),
      ),
      activeQuestCount: v.number(),
      hasAnyPointsToday: v.boolean(),
      totalPointsToday: v.number(),
      pointsBreakdownToday: v.string(),
      latestActionName: v.union(v.string(), v.null()),
      recentActionNames: v.array(v.string()),
      recentUnlockName: v.union(v.string(), v.null()),
    }),
  },
  handler: async (ctx, args): Promise<string | null> => {
    const viewerState = await ctx.runQuery(api.families.viewerState, {});
    if (!viewerState.authenticated || !viewerState.membership) {
      throw new Error("Authentication required.");
    }
    if (viewerState.membership.familyId !== args.familyId) {
      throw new Error("You do not have access to this family.");
    }
    if (args.context.familyId !== args.familyId) {
      throw new Error(
        "AI beat context family does not match the active family.",
      );
    }
    return generateAiLine(args.prompt, args.context);
  },
});

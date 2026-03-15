"use node";

import { createStableId } from "@repo/domain";
import {
  resolveScriptRun,
  type ResolvedScriptRun,
  type ScriptContext,
} from "@repo/character-runtime";
import {
  getCompiledWorld,
  getMainCharacterScriptForOccasion,
  getPrefabInteractionScriptForWorld,
} from "@repo/game-world-content";
import { action } from "./_generated/server";
import { v } from "convex/values";

import { api } from "./_generated/api";

async function maybeGenerateAiLine(
  prompt: string,
  context: ScriptContext,
): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return null;
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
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
  });
  if (!response.ok) {
    return null;
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content?.trim() ?? null;
}

export const resolveOccasionRun = action({
  args: {
    familyId: v.string(),
    childId: v.string(),
    occasion: v.union(
      v.literal("app_open"),
      v.literal("character_tap"),
      v.literal("prefab_interaction"),
    ),
    worldId: v.optional(v.string()),
    prefabId: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<ResolvedScriptRun | null> => {
    if (args.occasion === "prefab_interaction" && !args.prefabId) {
      throw new Error("Prefab interaction runs require a prefabId.");
    }
    if (args.occasion === "prefab_interaction" && !args.worldId) {
      throw new Error("Prefab interaction runs require a worldId.");
    }

    const context: ScriptContext = await ctx.runQuery(
      api.character.occasionContext,
      args,
    );
    const generatedAt = new Date().toISOString();

    if (args.occasion === "prefab_interaction") {
      const worldId = args.worldId;
      const prefabId = args.prefabId;
      if (!worldId || !prefabId) {
        throw new Error(
          "Prefab interaction runs require both worldId and prefabId.",
        );
      }
      const world = getCompiledWorld(worldId);
      if (!world) {
        throw new Error(`World "${worldId}" was not found.`);
      }
      if (!world.objects.some((object) => object.prefabId === prefabId)) {
        throw new Error(
          `Prefab "${prefabId}" is not present in world "${worldId}".`,
        );
      }

      const interactionScript = getPrefabInteractionScriptForWorld(worldId, prefabId);
      if (!interactionScript) {
        return null;
      }

      return resolveScriptRun({
        runId: createStableId("run"),
        generatedAt,
        script: interactionScript,
        context,
        llmHandler: ({ prompt, context: aiContext }) =>
          maybeGenerateAiLine(prompt, aiContext),
      });
    }

    const script = getMainCharacterScriptForOccasion(args.occasion);
    if (!script) {
      return null;
    }

    return resolveScriptRun({
      runId: createStableId("run"),
      generatedAt,
      script,
      context,
      llmHandler: ({ prompt, context: aiContext }) =>
        maybeGenerateAiLine(prompt, aiContext),
    });
  },
});

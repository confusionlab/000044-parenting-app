"use node";

import { prepareCharacterMessage } from "@repo/character-runtime";
import { getScriptPack } from "@repo/game-world-content";
import { internalAction } from "./_generated/server";
import { v } from "convex/values";

import { internal } from "./_generated/api";

async function maybeGenerateLlmLine(promptHint: string, input: string): Promise<string | null> {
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
            "You write one short child-safe line. Keep facts grounded in the given context. No markdown.",
        },
        {
          role: "user",
          content: `${promptHint}\n\n${input}`,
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

export const prepareScheduledMessage = internalAction({
  args: {
    jobId: v.string(),
    token: v.number(),
  },
  handler: async (ctx, args) => {
    const job = await ctx.runQuery(internal.character.getJob, { jobId: args.jobId });
    if (!job || job.token !== args.token) {
      return { skipped: true };
    }
    const context = await ctx.runQuery(internal.character.preparationContext, {
      familyId: job.familyId,
      childId: job.childId,
      reason: job.reason,
    });
    const scriptPack =
      getScriptPack(context.characterId) ?? getScriptPack("spark");
    if (!scriptPack) {
      return { skipped: true };
    }
    const message = await prepareCharacterMessage({
      scriptPack,
      context,
      llmHandler: async ({ promptHint, context: llmContext }) => {
        const composed = [
          `Child name: ${llmContext.childName}`,
          `Recent actions: ${llmContext.recentActionNames.join(", ") || "none"}`,
          `Recent unlock: ${llmContext.recentUnlockName ?? "none"}`,
          `Parent note: ${llmContext.latestParentNote ?? "none"}`,
        ].join("\n");
        return (await maybeGenerateLlmLine(promptHint, composed)) ??
          `Your grown-up noticed: ${llmContext.latestParentNote}`;
      },
    });
    await ctx.runMutation(internal.character.savePreparedMessage, {
      familyId: job.familyId,
      childId: job.childId,
      characterId: job.characterId,
      reason: job.reason,
      linesJson: JSON.stringify(message.lines),
      badgesJson: JSON.stringify(message.badges),
      contextVersion: `${job.childId}:${job.reason}:${job.token}`,
      generatedAt: message.generatedAt,
    });
    return { ok: true };
  },
});

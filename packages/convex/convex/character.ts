import { getCharacterDefinition } from "@repo/game-world-content";
import { query } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { buildKidHomeView } from "./lib/projections";

function formatList(items: string[]) {
  if (items.length <= 1) {
    return items[0] ?? "0 points";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function formatPointsBreakdownToday(home: Awaited<ReturnType<typeof buildKidHomeView>>) {
  const entries = home.todayPointsSummary.byPointType.map(
    (entry) => `${entry.amount} ${entry.pointTypeName}`,
  );
  return formatList(entries);
}

export const occasionContext = query({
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
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const home = await buildKidHomeView(ctx, args.familyId, args.childId);
    const characterDefinition = getCharacterDefinition(home.child.selectedCharacterId);
    if (!characterDefinition) {
      throw new Error("Selected character definition was not found.");
    }

    const events = (await ctx.db
      .query("events")
      .withIndex("by_family_child", (query) =>
        query.eq("familyId", args.familyId).eq("childId", args.childId),
      )
      .collect())
      .map(
        (row) =>
          row.payload as {
            kind: string;
            snapshot?: { actionName?: string };
          },
      );

    const recentActionNames = [...events]
      .reverse()
      .filter((event) => event.kind === "action_logged")
      .slice(0, 5)
      .map((event) => event.snapshot?.actionName ?? "")
      .filter(Boolean);

    return {
      version: "v1" as const,
      familyId: args.familyId,
      childId: args.childId,
      childName: home.child.name,
      selectedCharacterId: home.child.selectedCharacterId,
      characterVariables: characterDefinition.scriptVariables,
      worldId: args.worldId ?? null,
      prefabId: args.prefabId ?? null,
      occasion: args.occasion,
      activeQuestCount: home.activeQuests.length,
      hasAnyPointsToday: home.todayPointsSummary.total > 0,
      totalPointsToday: home.todayPointsSummary.total,
      pointsBreakdownToday: formatPointsBreakdownToday(home),
      latestActionName: recentActionNames[0] ?? null,
      recentActionNames,
      recentUnlockName:
        home.recentActivity.find((entry) => entry.kind === "unlock")?.title ??
        null,
    };
  },
});

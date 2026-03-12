import type { PreparedMessage } from "@repo/domain";
import { query } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { buildKidHomeView } from "./lib/projections";

export const kidHome = query({
  args: {
    familyId: v.string(),
    childId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const home = await buildKidHomeView(ctx, args.familyId, args.childId);
    const prepared = await ctx.db
      .query("preparedMessages")
      .withIndex("by_family_child_reason", (query) =>
        query.eq("familyId", args.familyId).eq("childId", args.childId).eq("reason", "daily_open"),
      )
      .collect();
    const currentMessage = prepared
      .filter((message) => !message.replacedAt)
      .sort((left, right) => right.generatedAt.localeCompare(left.generatedAt))[0];

    return {
      ...home,
      preparedMessage: currentMessage
        ? {
            ...currentMessage,
            lines: JSON.parse(currentMessage.linesJson) as PreparedMessage["lines"],
            badges: JSON.parse(currentMessage.badgesJson) as string[],
          }
        : null,
    };
  },
});

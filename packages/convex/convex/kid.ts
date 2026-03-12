import { createStableId, type PreparedMessage } from "@repo/domain";
import { getCompiledWorld } from "@repo/game-world-content";
import {
  createInitialWorldState,
  serializePersistentWorldState,
  type WorldPersistentState,
} from "@repo/game-world-runtime";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { buildKidHomeView } from "./lib/projections";
import { parseJsonSafely } from "./lib/security";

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

export const saveWorldState = mutation({
  args: {
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    worldId: v.string(),
    stateJson: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);

    if (args.ownerScopeType === "family_shared" && args.ownerScopeId !== args.familyId) {
      throw new Error("Family-shared world state must be stored against the current family.");
    }

    if (args.ownerScopeType === "child") {
      const child = await ctx.db
        .query("children")
        .withIndex("by_domain_id", (query) => query.eq("id", args.ownerScopeId))
        .unique();
      if (!child || child.familyId !== args.familyId) {
        throw new Error("Child world state can only be stored for a child in the current family.");
      }
    }

    const manifest = getCompiledWorld(args.worldId);
    if (!manifest) {
      throw new Error("World not found.");
    }
    if (manifest.scopeType !== args.ownerScopeType) {
      throw new Error("World scope does not match the requested owner scope.");
    }

    const parsed = parseJsonSafely<Partial<WorldPersistentState>>(args.stateJson, {});
    const sanitizedState = serializePersistentWorldState(createInitialWorldState(manifest, parsed));
    const now = new Date().toISOString();
    const existing = await ctx.db
      .query("worldStates")
      .withIndex("by_family_owner_world", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("ownerScopeType", args.ownerScopeType)
          .eq("ownerScopeId", args.ownerScopeId)
          .eq("worldId", args.worldId),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        contentRevision: manifest.contentRevision,
        stateJson: JSON.stringify(sanitizedState),
        updatedAt: now,
      });
      return {
        ok: true,
        worldStateId: existing.id,
        updatedAt: now,
      };
    }

    const worldStateId = createStableId("world_state");
    await ctx.db.insert("worldStates", {
      id: worldStateId,
      familyId: args.familyId,
      ownerScopeType: args.ownerScopeType,
      ownerScopeId: args.ownerScopeId,
      worldId: args.worldId,
      contentRevision: manifest.contentRevision,
      stateJson: JSON.stringify(sanitizedState),
      createdAt: now,
      updatedAt: now,
    });

    return {
      ok: true,
      worldStateId,
      updatedAt: now,
    };
  },
});

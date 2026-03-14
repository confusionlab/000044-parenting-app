import { createStableId, type PreparedMessage } from "@repo/domain";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { insertDomainEvent } from "./lib/events";
import { buildKidHomeView } from "./lib/projections";
import { internal } from "./_generated/api";

export const preparationContext = internalQuery({
  args: {
    familyId: v.string(),
    childId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const home = await buildKidHomeView(ctx, args.familyId, args.childId);
    const events = (await ctx.db
      .query("events")
      .withIndex("by_family_child", (query) =>
        query.eq("familyId", args.familyId).eq("childId", args.childId),
      )
      .collect())
      .map((row) => row.payload as { kind: string; noteText?: string; snapshot?: { actionName?: string } });
    const latestParentNote = [...events]
      .reverse()
      .find((event) => event.kind === "parent_note_logged")?.noteText ?? null;
    const recentActionNames = [...events]
      .reverse()
      .filter((event) => event.kind === "action_logged")
      .slice(0, 5)
      .map((event) => event.snapshot?.actionName ?? "")
      .filter(Boolean);
    const repeatOpenCount = events.filter((event) => event.kind === "kid_session_opened").length;

    return {
      childName: home.child.name,
      characterId: home.child.selectedCharacterId,
      activeQuestCount: home.activeQuests.length,
      recentPoints: Object.values(home.balances).reduce((sum, value) => sum + value, 0),
      recentUnlockName: home.recentActivity.find((entry) => entry.kind === "unlock")?.title ?? null,
      latestParentNote,
      recentActionNames,
      isRepeatOpen: repeatOpenCount > 1,
      familyId: args.familyId,
      childId: args.childId,
      reason: args.reason,
      generatedAt: new Date().toISOString(),
    };
  },
});

export const savePreparedMessage = internalMutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    characterId: v.string(),
    reason: v.string(),
    linesJson: v.string(),
    badgesJson: v.string(),
    contextVersion: v.string(),
    generatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const currentMessages = await ctx.db
      .query("preparedMessages")
      .withIndex("by_family_child_character_reason", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("childId", args.childId)
          .eq("characterId", args.characterId)
          .eq("reason", args.reason),
      )
      .collect();
    for (const message of currentMessages.filter((item) => !item.replacedAt)) {
      await ctx.db.patch(message._id, { replacedAt: args.generatedAt });
    }
    const messageId = createStableId("msg");
    await ctx.db.insert("preparedMessages", {
      messageId,
      familyId: args.familyId,
      childId: args.childId,
      characterId: args.characterId,
      reason: args.reason,
      linesJson: args.linesJson,
      badgesJson: args.badgesJson,
      contextVersion: args.contextVersion,
      generatedAt: args.generatedAt,
    });
    await insertDomainEvent(ctx, {
      kind: "prepared_character_message_generated",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      characterId: args.characterId,
      occurredAt: args.generatedAt,
      messageId,
      preparationReason: args.reason,
      contextVersion: args.contextVersion,
      expiresAt: null,
    });
    return { messageId };
  },
});

export const getJob = internalQuery({
  args: {
    jobId: v.string(),
  },
  handler: async (ctx, args) => {
    return ctx.db
      .query("messagePreparationJobs")
      .withIndex("by_domain_id", (query) => query.eq("id", args.jobId))
      .unique();
  },
});

export const getPreparedMessage = query({
  args: {
    familyId: v.string(),
    childId: v.string(),
    characterId: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const reason = args.reason ?? "daily_open";
    const selectedCharacterId =
      args.characterId ??
      (
        await ctx.db
          .query("children")
          .withIndex("by_domain_id", (query) => query.eq("id", args.childId))
          .unique()
      )?.selectedCharacterId;
    if (!selectedCharacterId) {
      return null;
    }
    const messages = await ctx.db
      .query("preparedMessages")
      .withIndex("by_family_child_character_reason", (query) =>
        query
          .eq("familyId", args.familyId)
          .eq("childId", args.childId)
          .eq("characterId", selectedCharacterId)
          .eq("reason", reason),
      )
      .collect();
    const current = messages
      .filter((message) => !message.replacedAt)
      .sort((left, right) => right.generatedAt.localeCompare(left.generatedAt))[0];
    return current
      ? {
          ...current,
          lines: JSON.parse(current.linesJson) as PreparedMessage["lines"],
          badges: JSON.parse(current.badgesJson) as string[],
        }
      : null;
  },
});

export const prepareNow = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const child = await ctx.db
      .query("children")
      .withIndex("by_domain_id", (query) => query.eq("id", args.childId))
      .unique();
    if (!child || child.familyId !== args.familyId) {
      throw new Error("Child not found.");
    }
    const jobId = createStableId("prep");
    await ctx.db.insert("messagePreparationJobs", {
      id: jobId,
      familyId: args.familyId,
      childId: args.childId,
      characterId: child.selectedCharacterId,
      reason: args.reason,
      token: 1,
      requestedAt: new Date().toISOString(),
    });
    await ctx.scheduler.runAfter(0, internal.characterNode.prepareScheduledMessage, {
      jobId,
      token: 1,
    });
    return { ok: true };
  },
});

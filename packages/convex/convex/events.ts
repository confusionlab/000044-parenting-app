import { createStableId, getLocalDateKey, type DomainEvent } from "@repo/domain";
import { mutation, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import {
  getActionRequestStatus,
  getTicketRequestStatus,
  insertDomainEvent,
  logActionForChildren,
  materializeProgression,
  resolveTicket,
} from "./lib/events";
import { buildDashboardView, loadFamilyGraph } from "./lib/projections";

async function loadFamilyEventsByKinds(
  ctx: MutationCtx,
  familyId: string,
  kinds: DomainEvent["kind"][],
): Promise<DomainEvent[]> {
  const batches = await Promise.all(
    kinds.map((kind) =>
      ctx.db
        .query("events")
        .withIndex("by_family_kind", (query) =>
          query.eq("familyId", familyId).eq("kind", kind),
        )
        .collect(),
    ),
  );

  return batches.flatMap((rows) => rows.map((row) => row.payload));
}

export const logAction = mutation({
  args: {
    familyId: v.string(),
    childIds: v.array(v.string()),
    actionDefinitionId: v.string(),
    noteText: v.optional(v.string()),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    await logActionForChildren(ctx, {
      familyId: args.familyId,
      childIds: args.childIds,
      actionDefinitionId: args.actionDefinitionId,
      actorMembershipId: membership.id,
      noteText: args.noteText,
      source: "parent_quick_add",
      idempotencyKey: args.idempotencyKey,
    });
    return { ok: true };
  },
});

export const submitChildActionRequest = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    actionDefinitionId: v.string(),
    noteText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const graph = await loadFamilyGraph(ctx, args.familyId, "published");
    const action = graph.actionDefinitions.find((item) => item.id === args.actionDefinitionId);
    if (!action) {
      throw new Error("Action not found.");
    }
    const now = new Date().toISOString();
    await insertDomainEvent(ctx, {
      kind: "action_request_submitted",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: now,
      actionDefinitionId: action.id,
      actionName: action.name,
      noteText: args.noteText ?? null,
    });
    return { ok: true };
  },
});

export const approveActionRequest = mutation({
  args: {
    familyId: v.string(),
    requestEventId: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const request = await ctx.db
      .query("events")
      .withIndex("by_event_id", (query) => query.eq("eventId", args.requestEventId))
      .unique();
    if (!request || request.familyId !== args.familyId || request.kind !== "action_request_submitted") {
      throw new Error("Request not found.");
    }
    const requestStatus = getActionRequestStatus(
      await loadFamilyEventsByKinds(ctx, args.familyId, ["action_request_resolved"]),
      args.requestEventId,
    );
    if (requestStatus === "approved") {
      return { ok: true };
    }
    if (requestStatus === "rejected") {
      throw new Error("Request already rejected.");
    }
    await insertDomainEvent(ctx, {
      kind: "action_request_resolved",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: request.childId!,
      occurredAt: new Date().toISOString(),
      requestEventId: args.requestEventId,
      resolution: "approved",
      actorMembershipId: membership.id,
      rejectionReason: null,
    });
    await logActionForChildren(ctx, {
      familyId: args.familyId,
      childIds: [request.childId!],
      actionDefinitionId: request.payload.actionDefinitionId as string,
      actorMembershipId: membership.id,
      noteText: request.payload.noteText as string | null,
      source: "child_request_approved",
      idempotencyKey: createStableId("idem"),
    });
    return { ok: true };
  },
});

export const rejectActionRequest = mutation({
  args: {
    familyId: v.string(),
    requestEventId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const request = await ctx.db
      .query("events")
      .withIndex("by_event_id", (query) => query.eq("eventId", args.requestEventId))
      .unique();
    if (!request || request.familyId !== args.familyId || request.kind !== "action_request_submitted") {
      throw new Error("Request not found.");
    }
    const requestStatus = getActionRequestStatus(
      await loadFamilyEventsByKinds(ctx, args.familyId, ["action_request_resolved"]),
      args.requestEventId,
    );
    if (requestStatus === "rejected") {
      return { ok: true };
    }
    if (requestStatus === "approved") {
      throw new Error("Request already approved.");
    }
    await insertDomainEvent(ctx, {
      kind: "action_request_resolved",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: request.childId!,
      occurredAt: new Date().toISOString(),
      requestEventId: args.requestEventId,
      resolution: "rejected",
      actorMembershipId: membership.id,
      rejectionReason: args.reason,
    });
    return { ok: true };
  },
});

export const logParentNote = mutation({
  args: {
    familyId: v.string(),
    childIds: v.array(v.string()),
    noteText: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const now = new Date().toISOString();
    for (const childId of args.childIds) {
      await insertDomainEvent(ctx, {
        kind: "parent_note_logged",
        eventId: createStableId("evt"),
        familyId: args.familyId,
        childId,
        occurredAt: now,
        noteType: "shout_out",
        noteText: args.noteText,
        actorMembershipId: membership.id,
      });
    }
    return { ok: true };
  },
});

export const voidAction = mutation({
  args: {
    familyId: v.string(),
    eventId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const original = await ctx.db
      .query("events")
      .withIndex("by_event_id", (query) => query.eq("eventId", args.eventId))
      .unique();
    if (!original || original.kind !== "action_logged" || original.familyId !== args.familyId) {
      throw new Error("Action event not found.");
    }
    await insertDomainEvent(ctx, {
      kind: "action_voided",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: original.childId!,
      occurredAt: new Date().toISOString(),
      originalEventId: args.eventId,
      reason: args.reason,
      actorMembershipId: membership.id,
    });
    return { ok: true };
  },
});

export const requestTicketPurchase = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    ticketDefinitionId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const ticket = resolveTicket(dashboard.ticketDefinitions, args.ticketDefinitionId);
    const balance = dashboard.projection.balancesByChild[args.childId]?.[ticket.pointTypeId] ?? 0;
    const availability = dashboard.projection.ticketAvailabilityByChild[args.childId]?.[ticket.id];
    if (balance < ticket.costPoints) {
      throw new Error("Not enough points.");
    }
    if (availability && !availability.allowed) {
      throw new Error("This ticket is currently rate limited.");
    }
    await insertDomainEvent(ctx, {
      kind: "ticket_purchase_requested",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: new Date().toISOString(),
      snapshot: {
        ticketDefinitionId: ticket.id,
        ticketName: ticket.name,
        pointTypeId: ticket.pointTypeId,
        pointTypeName:
          dashboard.pointTypes.find((item) => item.id === ticket.pointTypeId)?.name ?? "Points",
        costPoints: ticket.costPoints,
      },
    });
    return { ok: true };
  },
});

export const approveTicketRequest = mutation({
  args: {
    familyId: v.string(),
    requestEventId: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const request = await ctx.db
      .query("events")
      .withIndex("by_event_id", (query) => query.eq("eventId", args.requestEventId))
      .unique();
    if (!request || request.familyId !== args.familyId || request.kind !== "ticket_purchase_requested") {
      throw new Error("Ticket request not found.");
    }
    const requestStatus = getTicketRequestStatus(
      await loadFamilyEventsByKinds(ctx, args.familyId, [
        "ticket_request_rejected",
        "ticket_purchased",
      ]),
      args.requestEventId,
    );
    if (requestStatus === "purchased") {
      return { ok: true };
    }
    if (requestStatus === "rejected") {
      throw new Error("Ticket request already rejected.");
    }
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const balance =
      dashboard.projection.balancesByChild[request.childId!]?.[request.payload.snapshot.pointTypeId as string] ?? 0;
    if (balance < (request.payload.snapshot.costPoints as number)) {
      throw new Error("The child no longer has enough points.");
    }
    await insertDomainEvent(ctx, {
      kind: "ticket_purchased",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: request.childId!,
      occurredAt: new Date().toISOString(),
      requestEventId: args.requestEventId,
      actorMembershipId: membership.id,
      snapshot: request.payload.snapshot as {
        ticketDefinitionId: string;
        ticketName: string;
        pointTypeId: string;
        pointTypeName: string;
        costPoints: number;
      },
    });
    return { ok: true };
  },
});

export const purchaseTicket = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
    ticketDefinitionId: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const ticket = resolveTicket(dashboard.ticketDefinitions, args.ticketDefinitionId);
    const balance = dashboard.projection.balancesByChild[args.childId]?.[ticket.pointTypeId] ?? 0;
    const availability = dashboard.projection.ticketAvailabilityByChild[args.childId]?.[ticket.id];
    if (balance < ticket.costPoints) {
      throw new Error("Not enough points.");
    }
    if (availability && !availability.allowed) {
      throw new Error("This ticket is currently rate limited.");
    }

    await insertDomainEvent(ctx, {
      kind: "ticket_purchased",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: new Date().toISOString(),
      requestEventId: null,
      actorMembershipId: membership.id,
      snapshot: {
        ticketDefinitionId: ticket.id,
        ticketName: ticket.name,
        pointTypeId: ticket.pointTypeId,
        pointTypeName:
          dashboard.pointTypes.find((item) => item.id === ticket.pointTypeId)?.name ?? "Points",
        costPoints: ticket.costPoints,
      },
    });
    return { ok: true };
  },
});

export const rejectTicketRequest = mutation({
  args: {
    familyId: v.string(),
    requestEventId: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const membership = await requireFamilyMembership(ctx, args.familyId);
    const request = await ctx.db
      .query("events")
      .withIndex("by_event_id", (query) => query.eq("eventId", args.requestEventId))
      .unique();
    if (!request || request.familyId !== args.familyId || request.kind !== "ticket_purchase_requested") {
      throw new Error("Ticket request not found.");
    }
    const requestStatus = getTicketRequestStatus(
      await loadFamilyEventsByKinds(ctx, args.familyId, [
        "ticket_request_rejected",
        "ticket_purchased",
      ]),
      args.requestEventId,
    );
    if (requestStatus === "rejected") {
      return { ok: true };
    }
    if (requestStatus === "purchased") {
      throw new Error("Ticket request already purchased.");
    }
    await insertDomainEvent(ctx, {
      kind: "ticket_request_rejected",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: request.childId!,
      occurredAt: new Date().toISOString(),
      requestEventId: args.requestEventId,
      actorMembershipId: membership.id,
      reason: args.reason,
    });
    return { ok: true };
  },
});

export const recordKidSessionOpen = mutation({
  args: {
    familyId: v.string(),
    childId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const graph = await loadFamilyGraph(ctx, args.familyId, "published");
    const localDate = getLocalDateKey(new Date().toISOString(), graph.family.timezone);
    const count = graph.events.filter(
      (event) => event.kind === "kid_session_opened" && event.childId === args.childId && event.localDate === localDate,
    ).length;
    await insertDomainEvent(ctx, {
      kind: "kid_session_opened",
      eventId: createStableId("evt"),
      familyId: args.familyId,
      childId: args.childId,
      occurredAt: new Date().toISOString(),
      localDate,
      sessionSequence: count + 1,
    });
    await materializeProgression(ctx, args.familyId);
    return { ok: true };
  },
});

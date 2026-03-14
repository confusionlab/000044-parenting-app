import { query } from "./_generated/server";
import { v } from "convex/values";

import { requireFamilyMembership } from "./lib/auth";
import { buildDashboardView } from "./lib/projections";

export const parentDashboard = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const questBookEntries = dashboard.projection.questBookEntries;
    const compareQuestQueue = (
      left: (typeof questBookEntries)[number],
      right: (typeof questBookEntries)[number],
    ) => {
      if (left.ownerScopeType !== right.ownerScopeType) {
        return left.ownerScopeType.localeCompare(right.ownerScopeType);
      }
      if (left.ownerScopeId !== right.ownerScopeId) {
        return left.ownerScopeId.localeCompare(right.ownerScopeId);
      }
      if (left.queuePosition !== right.queuePosition) {
        return left.queuePosition - right.queuePosition;
      }
      return left.questId.localeCompare(right.questId);
    };
    return {
      family: dashboard.family,
      children: dashboard.children,
      categories: dashboard.categories,
      pointTypes: dashboard.pointTypes,
      balancesByChild: dashboard.projection.balancesByChild,
      actionAvailabilityByChild: dashboard.projection.actionAvailabilityByChild,
      ticketAvailabilityByChild: dashboard.projection.ticketAvailabilityByChild,
      actions: dashboard.actionDefinitions,
      tickets: dashboard.ticketDefinitions,
      activeQuests: dashboard.projection.activeQuestProgress,
      plannedQuests: questBookEntries
        .filter((quest) => quest.state === "queued")
        .sort(compareQuestQueue),
      completedQuests: questBookEntries
        .filter((quest) => quest.state === "completed")
        .sort((left, right) => {
          const leftCompletedAt = left.completedAt ?? "";
          const rightCompletedAt = right.completedAt ?? "";
          if (leftCompletedAt !== rightCompletedAt) {
            return rightCompletedAt.localeCompare(leftCompletedAt);
          }
          return compareQuestQueue(left, right);
        }),
      canceledQuests: questBookEntries
        .filter((quest) => quest.state === "canceled")
        .sort(compareQuestQueue),
      activeQuestLimitPerOwner: 3,
      recentActivity: dashboard.projection.recentActivity,
      draftConfigVersionId:
        dashboard.configVersion.status === "draft" ? dashboard.configVersion.id : null,
    };
  },
});

export const pendingApprovals = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    const events = dashboard.events;
    const resolvedActionRequestIds = new Set(
      events
        .filter((event) => event.kind === "action_request_resolved")
        .map((event) => event.requestEventId),
    );
    const pendingActionRequests = events.flatMap((event) =>
      event.kind === "action_request_submitted" && !resolvedActionRequestIds.has(event.eventId)
        ? [
            {
              requestId: event.eventId,
              childId: event.childId,
              actionName: event.actionName,
              noteText: event.noteText,
              occurredAt: event.occurredAt,
            },
          ]
        : [],
    );

    const resolvedTicketRequestIds = new Set(
      events
        .filter((event) => event.kind === "ticket_request_rejected")
        .map((event) => event.requestEventId),
    );
    const purchasedRequestIds = new Set(
      events
        .filter((event) => event.kind === "ticket_purchased")
        .map((event) => event.requestEventId)
        .filter(Boolean),
    );
    const pendingTicketRequests = events.flatMap((event) =>
      event.kind === "ticket_purchase_requested" &&
      !resolvedTicketRequestIds.has(event.eventId) &&
      !purchasedRequestIds.has(event.eventId)
        ? [
            {
              requestId: event.eventId,
              childId: event.childId,
              ticketName: event.snapshot.ticketName,
              costPoints: event.snapshot.costPoints,
              pointTypeName: event.snapshot.pointTypeName,
              occurredAt: event.occurredAt,
            },
          ]
        : [],
    );
    return {
      pendingActionRequests,
      pendingTicketRequests,
    };
  },
});

export const history = query({
  args: {
    familyId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireFamilyMembership(ctx, args.familyId);
    const dashboard = await buildDashboardView(ctx, args.familyId);
    return dashboard.projection.recentActivity;
  },
});

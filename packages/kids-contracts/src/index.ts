import {
  aiPersonalizationProfileSchema,
  childProfileSchema,
  familySchema,
  type FamilyProjection,
  ownerScopeTypeSchema,
  pointTypeSchema,
  type RateLimitResult,
  type ActivityEntry,
  type PointType,
  type QuestBookEntry,
  type QuestProgress,
  ticketDefinitionSchema,
  worldParameterValueSchema,
  actionDefinitionSchema,
} from "@repo/domain";
import { z } from "zod";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

export const contentPlatformSchema = z.enum(["ios"]);
export const contentReleaseChannelSchema = z.enum([
  "development",
  "staging",
  "production",
]);
export const contentReleaseStatusSchema = z.enum([
  "draft",
  "published",
  "archived",
]);

export const rateLimitResultSchema = z.object({
  allowed: z.boolean(),
  nextAvailableAt: z.string().nullable(),
  windowUsage: z.number().int().nonnegative(),
});

export const activityEntrySchema = z.object({
  id: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  title: z.string(),
  subtitle: z.string(),
  kind: z.enum([
    "action",
    "correction",
    "ticket_request",
    "ticket_purchase",
    "quest",
    "unlock",
    "note",
    "action_request",
  ]),
});

export const questProgressSchema = z.object({
  questId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  currentValue: z.number().int().nonnegative(),
  targetValue: z.number().int().positive(),
  isCompleted: z.boolean(),
  activatedAt: z.string(),
  questName: z.string(),
  challengeLabel: z.string(),
  progressLabel: z.string(),
  unlockDefinitionId: z.string().nullable(),
  unlockName: z.string().nullable(),
});

export const questBookEntrySchema = z.object({
  questId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  queuePosition: z.number().int().nonnegative(),
  state: z.enum(["queued", "active", "completed", "canceled"]),
  questName: z.string(),
  currentValue: z.number().int().nonnegative(),
  targetValue: z.number().int().positive(),
  progressLabel: z.string(),
  activatedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  unlockDefinitionId: z.string().nullable(),
  unlockName: z.string().nullable(),
});

export const pointSummarySchema = z.object({
  pointTypeId: z.string(),
  pointTypeName: z.string(),
  amount: z.number().int().nonnegative(),
});

export const todayPointsSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  byPointType: z.array(pointSummarySchema),
  featured: pointSummarySchema.nullable(),
});

export const childActionEntrySchema = actionDefinitionSchema.extend({
  availability: rateLimitResultSchema,
});

export const childTicketEntrySchema = ticketDefinitionSchema.extend({
  affordable: z.boolean(),
  availability: rateLimitResultSchema,
});

export const childWorldStateSchema = z.object({
  id: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  worldId: z.string(),
  contentRevision: z.string(),
  state: z.record(z.string(), jsonValueSchema),
  updatedAt: z.string(),
});

export const contentReleaseSchema = z.object({
  id: z.string(),
  platform: contentPlatformSchema,
  channel: contentReleaseChannelSchema,
  version: z.string(),
  unityVersion: z.string(),
  catalogUrl: z.string().url(),
  hashUrl: z.string().url(),
  baseUrl: z.string().url(),
  status: contentReleaseStatusSchema,
  createdAt: z.string(),
  publishedAt: z.string().nullable(),
});

export const childSnapshotSchema = z.object({
  family: familySchema.pick({
    id: true,
    name: true,
    timezone: true,
    activeConfigVersionId: true,
    createdAt: true,
  }),
  child: childProfileSchema,
  pointTypes: z.array(pointTypeSchema),
  balances: z.record(z.string(), z.number().int()),
  todayPointsSummary: todayPointsSummarySchema,
  unlockedIds: z.array(z.string()),
  sharedUnlockedIds: z.array(z.string()),
  recentActivity: z.array(activityEntrySchema),
  activeQuests: z.array(questProgressSchema),
  plannedQuests: z.array(questBookEntrySchema),
  completedQuests: z.array(questBookEntrySchema),
  canceledQuests: z.array(questBookEntrySchema),
  availableActions: z.array(childActionEntrySchema),
  ticketCatalog: z.array(childTicketEntrySchema),
  worldStates: z.array(childWorldStateSchema),
  worldParameterValues: z.array(worldParameterValueSchema),
  aiProfile: aiPersonalizationProfileSchema.nullable(),
  contentRelease: contentReleaseSchema.nullable(),
  generatedAt: z.string(),
});

export const childLaunchContextSchema = z.object({
  familyId: z.string(),
  childId: z.string(),
  platform: contentPlatformSchema,
  channel: contentReleaseChannelSchema,
  launchedAt: z.string(),
});

export const childBootstrapSchema = z.object({
  launchContext: childLaunchContextSchema,
  snapshot: childSnapshotSchema,
});

export const aiBeatContextSchema = z.object({
  version: z.literal("v1"),
  familyId: z.string(),
  childId: z.string(),
  childName: z.string(),
  selectedCharacterId: z.string(),
  characterVariables: z.record(z.string(), z.string()),
  worldId: z.string().nullable(),
  prefabId: z.string().nullable(),
  occasion: z.enum(["app_open", "character_tap", "prefab_interaction"]),
  activeQuestCount: z.number().int().nonnegative(),
  hasAnyPointsToday: z.boolean(),
  totalPointsToday: z.number().int().nonnegative(),
  pointsBreakdownToday: z.string(),
  latestActionName: z.string().nullable(),
  recentActionNames: z.array(z.string()),
  recentUnlockName: z.string().nullable(),
});

export const unityBridgeCommandSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("bootstrap"),
    payload: childBootstrapSchema,
  }),
  z.object({
    kind: z.literal("snapshot"),
    payload: childSnapshotSchema,
  }),
  z.object({
    kind: z.literal("error"),
    payload: z.object({
      code: z.string(),
      message: z.string(),
    }),
  }),
  z.object({
    kind: z.literal("request_result"),
    payload: z.object({
      requestKind: z.enum(["ticket", "action"]),
      success: z.boolean(),
      message: z.string().nullable().optional(),
    }),
  }),
  z.object({
    kind: z.literal("ai_line_result"),
    payload: z.object({
      requestId: z.string(),
      success: z.boolean(),
      line: z.string().nullable().optional(),
      error: z.string().nullable().optional(),
    }),
  }),
]);

export const unityBridgeEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ready"),
    payload: z.object({
      unityVersion: z.string().optional(),
    }),
  }),
  z.object({
    kind: z.literal("open_menu"),
    payload: z.object({}),
  }),
  z.object({
    kind: z.literal("refresh_snapshot"),
    payload: z.object({}),
  }),
  z.object({
    kind: z.literal("request_ticket"),
    payload: z.object({
      familyId: z.string(),
      childId: z.string(),
      ticketDefinitionId: z.string(),
    }),
  }),
  z.object({
    kind: z.literal("request_action_credit"),
    payload: z.object({
      familyId: z.string(),
      childId: z.string(),
      actionDefinitionId: z.string(),
      noteText: z.string().nullable().optional(),
    }),
  }),
  z.object({
    kind: z.literal("generate_ai_beat_line"),
    payload: z.object({
      requestId: z.string(),
      familyId: z.string(),
      prompt: z.string(),
      context: aiBeatContextSchema,
    }),
  }),
]);

export type ContentPlatform = z.infer<typeof contentPlatformSchema>;
export type ContentReleaseChannel = z.infer<typeof contentReleaseChannelSchema>;
export type ContentReleaseStatus = z.infer<typeof contentReleaseStatusSchema>;
export type ContentRelease = z.infer<typeof contentReleaseSchema>;
export type ChildSnapshot = z.infer<typeof childSnapshotSchema>;
export type ChildBootstrap = z.infer<typeof childBootstrapSchema>;
export type AiBeatContext = z.infer<typeof aiBeatContextSchema>;
export type UnityBridgeCommand = z.infer<typeof unityBridgeCommandSchema>;
export type UnityBridgeEvent = z.infer<typeof unityBridgeEventSchema>;

export function buildChildSnapshot(input: ChildSnapshot): ChildSnapshot {
  return childSnapshotSchema.parse(input);
}

export function buildChildBootstrap(input: ChildBootstrap): ChildBootstrap {
  return childBootstrapSchema.parse(input);
}

export type ChildActionEntry = z.infer<typeof childActionEntrySchema>;
export type ChildTicketEntry = z.infer<typeof childTicketEntrySchema>;
export type ChildWorldState = z.infer<typeof childWorldStateSchema>;
export type PointSummary = z.infer<typeof pointSummarySchema>;
export type TodayPointsSummary = z.infer<typeof todayPointsSummarySchema>;
export type RateLimitResultShape = z.infer<typeof rateLimitResultSchema>;
export type ActivityEntryShape = z.infer<typeof activityEntrySchema>;
export type QuestProgressShape = z.infer<typeof questProgressSchema>;
export type QuestBookEntryShape = z.infer<typeof questBookEntrySchema>;

export function fromProjectionRateLimitResult(
  result: RateLimitResult,
): RateLimitResultShape {
  return rateLimitResultSchema.parse(result);
}

export function fromProjectionActivityEntry(
  entry: ActivityEntry,
): ActivityEntryShape {
  return activityEntrySchema.parse(entry);
}

export function fromProjectionQuestProgress(
  quest: QuestProgress,
): QuestProgressShape {
  return questProgressSchema.parse(quest);
}

export function fromProjectionQuestBookEntry(
  quest: QuestBookEntry,
): QuestBookEntryShape {
  return questBookEntrySchema.parse(quest);
}

export function normalizeBalances(
  balances: FamilyProjection["balancesByChild"][string] | undefined,
): Record<string, number> {
  if (!balances) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(balances).map(([pointTypeId, amount]) => [
      pointTypeId,
      Math.max(0, Math.trunc(amount)),
    ]),
  );
}

export function sortPointTypes(pointTypes: readonly PointType[]): readonly PointType[] {
  return [...pointTypes].sort((left, right) =>
    left.sortOrder === right.sortOrder
      ? left.name.localeCompare(right.name)
      : left.sortOrder - right.sortOrder,
  );
}

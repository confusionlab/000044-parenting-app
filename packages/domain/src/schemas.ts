import { z } from "zod";

export const familyRoleSchema = z.enum(["owner", "parent"]);
export const ownerScopeTypeSchema = z.enum(["child", "family_shared"]);
export const configStatusSchema = z.enum(["draft", "published", "archived"]);
export const entityStatusSchema = z.enum(["active", "archived"]);
export const panelTypeSchema = z.enum(["actions", "tickets"]);
export const pointTypeIconSchema = z.enum([
  "star",
  "leaf",
  "heart",
  "spark",
  "moon",
  "sun",
  "book",
]);

export const rateLimitPolicySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none") }),
  z.object({ type: z.literal("once_per_day") }),
  z.object({ type: z.literal("once_per_week") }),
  z.object({
    type: z.literal("rolling_window"),
    maxCount: z.number().int().positive(),
    windowDays: z.number().int().positive(),
  }),
]);

export const familySchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  timezone: z.string().min(1),
  activeConfigVersionId: z.string().nullable().default(null),
  parentPinHash: z.string().min(1),
  createdAt: z.string(),
});

export const familyMembershipSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  identityToken: z.string(),
  email: z.string().email(),
  displayName: z.string().min(1),
  role: familyRoleSchema,
  joinedAt: z.string(),
});

export const familyInviteSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  inviteCode: z.string().min(6),
  email: z.string().email().nullable().default(null),
  role: familyRoleSchema,
  createdByMembershipId: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  acceptedAt: z.string().nullable().default(null),
});

export const childProfileSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  name: z.string().min(1),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  avatarEmoji: z.string().min(1).max(8),
  selectedCharacterId: z.string(),
  createdAt: z.string(),
  sortOrder: z.number().int().nonnegative(),
});

export const catalogCategorySchema = z.object({
  id: z.string(),
  familyId: z.string(),
  panelType: panelTypeSchema,
  name: z.string().min(1),
  parentCategoryId: z.string().nullable().default(null),
  sortOrder: z.number().int().nonnegative(),
  status: entityStatusSchema.default("active"),
});

export const pointTypeSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  name: z.string().min(1),
  icon: pointTypeIconSchema.default("star"),
  status: entityStatusSchema.default("active"),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const actionDefinitionSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  name: z.string().min(1),
  pointTypeId: z.string(),
  pointsAwarded: z.number().int().positive(),
  categoryId: z.string().nullable().default(null),
  rateLimitPolicy: rateLimitPolicySchema.default({ type: "none" }),
  status: entityStatusSchema.default("active"),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const ticketDefinitionSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  name: z.string().min(1),
  pointTypeId: z.string(),
  costPoints: z.number().int().positive(),
  categoryId: z.string().nullable().default(null),
  rateLimitPolicy: rateLimitPolicySchema.default({ type: "none" }),
  status: entityStatusSchema.default("active"),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const questTemplateTypeSchema = z.enum([
  "action_count",
  "point_total_by_type",
  "streak_by_action",
  "timeboxed_action_count",
  "timeboxed_point_total",
  "co_action_count",
  "co_streak_by_action",
]);

export const questScaleSchema = z.enum(["small", "medium", "large"]);

export const questTemplateParamsSchema = z.object({
  actionDefinitionId: z.string().nullable().default(null),
  pointTypeId: z.string().nullable().default(null),
  targetCount: z.number().int().positive().default(1),
  durationDays: z.number().int().positive().nullable().default(null),
  startAt: z.string().nullable().default(null),
  endAt: z.string().nullable().default(null),
  retroactive: z.boolean().default(false),
});

export const questDefinitionSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  name: z.string().min(1),
  scopeType: ownerScopeTypeSchema,
  templateType: questTemplateTypeSchema,
  templateParams: questTemplateParamsSchema,
  scale: questScaleSchema,
  sourceType: z.enum(["parent_created", "system_generated_default"]),
  preferredTheme: z.string().nullable().default(null),
  status: entityStatusSchema.default("active"),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const questQueueStateSchema = z.enum(["queued", "active", "completed"]);

export const questQueueEntrySchema = z.object({
  id: z.string(),
  familyId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  questDefinitionId: z.string(),
  position: z.number().int().nonnegative(),
  activationRule: z.enum(["manual", "queue_order"]).default("queue_order"),
  manualPriorityOverride: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .default(null),
  activatedAt: z.string().nullable().default(null),
  state: questQueueStateSchema.default("queued"),
});

export const aiPersonalizationProfileSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  tonePrefs: z.array(z.string()).default([]),
  communicationPrefs: z.array(z.string()).default([]),
  childContext: z.array(z.string()).default([]),
  specialDays: z.array(
    z.object({
      label: z.string(),
      date: z.string(),
    }),
  ),
  safetyStatus: z.enum(["draft", "approved"]).default("draft"),
  updatedAt: z.string(),
});

export const worldPersonalizationProfileSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  themedPreferences: z.array(
    z.object({
      theme: z.string(),
      value: z.string(),
    }),
  ),
  textInputs: z.array(
    z.object({
      key: z.string(),
      value: z.string(),
    }),
  ),
  imageAssetRefs: z.array(z.string()).default([]),
  updatedAt: z.string(),
});

export const worldParameterValueSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  parameterKey: z.string(),
  value: z.union([z.string(), z.number(), z.boolean()]),
  updatedAt: z.string(),
});

export const privateImageMediaSchema = z.object({
  id: z.string(),
  familyId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  storageId: z.string(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable().default(null),
});

export const resolvedPrivateImageMediaSchema = privateImageMediaSchema.extend({
  url: z.string().nullable().default(null),
});

export const unlockDefinitionSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  sizeClass: questScaleSchema,
  theme: z.string(),
  worldId: z.string(),
  objectId: z.string().nullable().default(null),
  narrativeCopy: z.string().min(1),
});

export const actionSnapshotSchema = z.object({
  actionDefinitionId: z.string(),
  actionName: z.string(),
  pointTypeId: z.string(),
  pointTypeName: z.string(),
  pointsAwarded: z.number().int(),
  categoryId: z.string().nullable().default(null),
});

export const ticketSnapshotSchema = z.object({
  ticketDefinitionId: z.string(),
  ticketName: z.string(),
  pointTypeId: z.string(),
  pointTypeName: z.string(),
  costPoints: z.number().int().positive(),
});

export const questSnapshotSchema = z.object({
  questDefinitionId: z.string(),
  questName: z.string(),
  scale: questScaleSchema,
  scopeType: ownerScopeTypeSchema,
});

export const actionLoggedEventSchema = z.object({
  kind: z.literal("action_logged"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  localDate: z.string(),
  idempotencyKey: z.string(),
  source: z.enum([
    "parent_quick_add",
    "child_request_approved",
    "admin_adjustment",
  ]),
  actorMembershipId: z.string().nullable().default(null),
  snapshot: actionSnapshotSchema,
});

export const actionVoidedEventSchema = z.object({
  kind: z.literal("action_voided"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  originalEventId: z.string(),
  reason: z.string().min(1),
  actorMembershipId: z.string().nullable().default(null),
});

export const parentNoteLoggedEventSchema = z.object({
  kind: z.literal("parent_note_logged"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  noteType: z.enum(["shout_out", "encouragement", "context"]),
  noteText: z.string().min(1).max(280),
  actorMembershipId: z.string(),
});

export const kidSessionOpenedEventSchema = z.object({
  kind: z.literal("kid_session_opened"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  localDate: z.string(),
  sessionSequence: z.number().int().nonnegative(),
});

export const pointsAdjustedEventSchema = z.object({
  kind: z.literal("points_adjusted"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  pointTypeId: z.string(),
  pointTypeName: z.string(),
  delta: z.number().int(),
  reason: z.string().min(1),
  actorMembershipId: z.string(),
});

export const actionRequestSubmittedEventSchema = z.object({
  kind: z.literal("action_request_submitted"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  actionDefinitionId: z.string(),
  actionName: z.string(),
  noteText: z.string().nullable().default(null),
});

export const actionRequestResolvedEventSchema = z.object({
  kind: z.literal("action_request_resolved"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  requestEventId: z.string(),
  resolution: z.enum(["approved", "rejected"]),
  actorMembershipId: z.string(),
  rejectionReason: z.string().nullable().default(null),
});

export const ticketPurchaseRequestedEventSchema = z.object({
  kind: z.literal("ticket_purchase_requested"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  snapshot: ticketSnapshotSchema,
});

export const ticketRequestRejectedEventSchema = z.object({
  kind: z.literal("ticket_request_rejected"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  requestEventId: z.string(),
  actorMembershipId: z.string(),
  reason: z.string().min(1),
});

export const ticketPurchasedEventSchema = z.object({
  kind: z.literal("ticket_purchased"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  occurredAt: z.string(),
  requestEventId: z.string().nullable().default(null),
  actorMembershipId: z.string(),
  snapshot: ticketSnapshotSchema,
});

export const questCompletedEventSchema = z.object({
  kind: z.literal("quest_completed"),
  eventId: z.string(),
  familyId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  occurredAt: z.string(),
  snapshot: questSnapshotSchema,
});

export const unlockGrantedEventSchema = z.object({
  kind: z.literal("unlock_granted"),
  eventId: z.string(),
  familyId: z.string(),
  ownerScopeType: ownerScopeTypeSchema,
  ownerScopeId: z.string(),
  occurredAt: z.string(),
  unlockDefinitionId: z.string(),
  questCompletedEventId: z.string(),
});

export const preparedCharacterMessageGeneratedEventSchema = z.object({
  kind: z.literal("prepared_character_message_generated"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  characterId: z.string(),
  occurredAt: z.string(),
  messageId: z.string(),
  preparationReason: z.string(),
  contextVersion: z.string(),
  expiresAt: z.string().nullable().default(null),
});

export const characterMessageServedEventSchema = z.object({
  kind: z.literal("character_message_served"),
  eventId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  characterId: z.string(),
  occurredAt: z.string(),
  messageId: z.string(),
  sessionId: z.string(),
});

export const domainEventSchema = z.discriminatedUnion("kind", [
  actionLoggedEventSchema,
  actionVoidedEventSchema,
  parentNoteLoggedEventSchema,
  kidSessionOpenedEventSchema,
  pointsAdjustedEventSchema,
  actionRequestSubmittedEventSchema,
  actionRequestResolvedEventSchema,
  ticketPurchaseRequestedEventSchema,
  ticketRequestRejectedEventSchema,
  ticketPurchasedEventSchema,
  questCompletedEventSchema,
  unlockGrantedEventSchema,
  preparedCharacterMessageGeneratedEventSchema,
  characterMessageServedEventSchema,
]);

export const preparedMessagePartSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("live_value"),
    key: z.enum([
      "child_name",
      "active_quest_count",
      "total_points_today",
      "points_breakdown_today",
      "featured_point_amount_today",
      "featured_point_type_name_today",
    ]),
  }),
]);

export const preparedMessageSchema = z.object({
  messageId: z.string(),
  familyId: z.string(),
  childId: z.string(),
  characterId: z.string(),
  reason: z.string(),
  lines: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      parts: z.array(preparedMessagePartSchema).default([]),
      tone: z
        .enum(["neutral", "celebration", "encouragement"])
        .default("neutral"),
    }),
  ),
  badges: z.array(z.string()).default([]),
  generatedAt: z.string(),
  expiresAt: z.string().nullable().default(null),
});

export type Family = z.infer<typeof familySchema>;
export type FamilyMembership = z.infer<typeof familyMembershipSchema>;
export type FamilyInvite = z.infer<typeof familyInviteSchema>;
export type ChildProfile = z.infer<typeof childProfileSchema>;
export type CatalogCategory = z.infer<typeof catalogCategorySchema>;
export type PointType = z.infer<typeof pointTypeSchema>;
export type ActionDefinition = z.infer<typeof actionDefinitionSchema>;
export type TicketDefinition = z.infer<typeof ticketDefinitionSchema>;
export type QuestDefinition = z.infer<typeof questDefinitionSchema>;
export type QuestQueueEntry = z.infer<typeof questQueueEntrySchema>;
export type AiPersonalizationProfile = z.infer<
  typeof aiPersonalizationProfileSchema
>;
export type WorldPersonalizationProfile = z.infer<
  typeof worldPersonalizationProfileSchema
>;
export type WorldParameterValue = z.infer<typeof worldParameterValueSchema>;
export type PrivateImageMedia = z.infer<typeof privateImageMediaSchema>;
export type ResolvedPrivateImageMedia = z.infer<
  typeof resolvedPrivateImageMediaSchema
>;
export type UnlockDefinition = z.infer<typeof unlockDefinitionSchema>;
export type ActionLoggedEvent = z.infer<typeof actionLoggedEventSchema>;
export type ParentNoteLoggedEvent = z.infer<typeof parentNoteLoggedEventSchema>;
export type TicketPurchasedEvent = z.infer<typeof ticketPurchasedEventSchema>;
export type QuestCompletedEvent = z.infer<typeof questCompletedEventSchema>;
export type DomainEvent = z.infer<typeof domainEventSchema>;
export type RateLimitPolicy = z.infer<typeof rateLimitPolicySchema>;
export type PreparedMessage = z.infer<typeof preparedMessageSchema>;

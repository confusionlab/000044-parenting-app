import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  families: defineTable({
    id: v.string(),
    name: v.string(),
    timezone: v.string(),
    activeConfigVersionId: v.string(),
    parentPinHash: v.string(),
    createdAt: v.string(),
  }).index("by_domain_id", ["id"]),
  memberships: defineTable({
    id: v.string(),
    familyId: v.string(),
    identityToken: v.string(),
    email: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("owner"), v.literal("parent")),
    joinedAt: v.string(),
  })
    .index("by_identity", ["identityToken"])
    .index("by_family", ["familyId"])
    .index("by_family_identity", ["familyId", "identityToken"]),
  invites: defineTable({
    id: v.string(),
    familyId: v.string(),
    inviteCode: v.string(),
    email: v.optional(v.string()),
    role: v.union(v.literal("owner"), v.literal("parent")),
    createdByMembershipId: v.string(),
    createdAt: v.string(),
    expiresAt: v.string(),
    acceptedAt: v.optional(v.string()),
  })
    .index("by_family", ["familyId"])
    .index("by_code", ["inviteCode"]),
  children: defineTable({
    id: v.string(),
    familyId: v.string(),
    name: v.string(),
    colorHex: v.string(),
    avatarEmoji: v.string(),
    selectedCharacterId: v.string(),
    characterDisplayName: v.optional(v.string()),
    createdAt: v.string(),
    sortOrder: v.number(),
  })
    .index("by_domain_id", ["id"])
    .index("by_family", ["familyId"]),
  configVersions: defineTable({
    id: v.string(),
    familyId: v.string(),
    label: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("published"),
      v.literal("archived"),
    ),
    createdAt: v.string(),
    publishedAt: v.optional(v.string()),
  })
    .index("by_domain_id", ["id"])
    .index("by_family", ["familyId"])
    .index("by_family_status", ["familyId", "status"]),
  categories: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    panelType: v.union(v.literal("actions"), v.literal("tickets")),
    name: v.string(),
    parentCategoryId: v.optional(v.string()),
    sortOrder: v.number(),
    status: v.union(v.literal("active"), v.literal("archived")),
  })
    .index("by_family_version", ["familyId", "configVersionId"])
    .index("by_family_id", ["familyId", "id"]),
  pointTypes: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    name: v.string(),
    icon: v.string(),
    status: v.union(v.literal("active"), v.literal("archived")),
    sortOrder: v.number(),
  })
    .index("by_family_version", ["familyId", "configVersionId"])
    .index("by_family_id", ["familyId", "id"]),
  actionDefinitions: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    name: v.string(),
    pointTypeId: v.string(),
    pointsAwarded: v.number(),
    categoryId: v.optional(v.string()),
    rateLimitPolicyJson: v.string(),
    status: v.union(v.literal("active"), v.literal("archived")),
    sortOrder: v.number(),
  })
    .index("by_family_version", ["familyId", "configVersionId"])
    .index("by_family_id", ["familyId", "id"]),
  ticketDefinitions: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    name: v.string(),
    pointTypeId: v.string(),
    costPoints: v.number(),
    categoryId: v.optional(v.string()),
    rateLimitPolicyJson: v.string(),
    status: v.union(v.literal("active"), v.literal("archived")),
    sortOrder: v.number(),
  })
    .index("by_family_version", ["familyId", "configVersionId"])
    .index("by_family_id", ["familyId", "id"]),
  quests: defineTable({
    id: v.string(),
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    name: v.string(),
    templateType: v.string(),
    templateParamsJson: v.string(),
    sourceType: v.union(
      v.literal("parent_created"),
      v.literal("system_generated_default"),
    ),
    preferredTheme: v.optional(v.string()),
    assignedUnlockDefinitionId: v.string(),
    position: v.number(),
    createdAt: v.string(),
    activatedAt: v.optional(v.string()),
    state: v.union(
      v.literal("queued"),
      v.literal("active"),
      v.literal("completed"),
      v.literal("canceled"),
    ),
  })
    .index("by_family", ["familyId"])
    .index("by_family_id", ["familyId", "id"])
    .index("by_family_owner", ["familyId", "ownerScopeType", "ownerScopeId"]),
  aiProfiles: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    tonePrefsJson: v.string(),
    communicationPrefsJson: v.string(),
    childContextJson: v.string(),
    specialDaysJson: v.string(),
    safetyStatus: v.union(v.literal("draft"), v.literal("approved")),
    updatedAt: v.string(),
  }).index("by_family_version", ["familyId", "configVersionId"]),
  worldProfiles: defineTable({
    id: v.string(),
    familyId: v.string(),
    configVersionId: v.string(),
    themedPreferencesJson: v.string(),
    textInputsJson: v.string(),
    imageAssetRefsJson: v.string(),
    updatedAt: v.string(),
  }).index("by_family_version", ["familyId", "configVersionId"]),
  worldParameterValues: defineTable({
    id: v.string(),
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    parameterKey: v.string(),
    value: v.union(v.string(), v.number(), v.boolean()),
    updatedAt: v.string(),
  })
    .index("by_family_owner", ["familyId", "ownerScopeType", "ownerScopeId"])
    .index("by_family_parameter", ["familyId", "parameterKey"]),
  privateImageMedia: defineTable({
    id: v.string(),
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    sizeBytes: v.number(),
    createdAt: v.string(),
    updatedAt: v.string(),
    deletedAt: v.optional(v.string()),
  })
    .index("by_family", ["familyId"])
    .index("by_family_owner", ["familyId", "ownerScopeType", "ownerScopeId"])
    .index("by_family_id", ["familyId", "id"]),
  worldStates: defineTable({
    id: v.string(),
    familyId: v.string(),
    ownerScopeType: v.union(v.literal("child"), v.literal("family_shared")),
    ownerScopeId: v.string(),
    worldId: v.string(),
    contentRevision: v.string(),
    stateJson: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_family_owner", ["familyId", "ownerScopeType", "ownerScopeId"])
    .index("by_family_owner_world", [
      "familyId",
      "ownerScopeType",
      "ownerScopeId",
      "worldId",
    ]),
  contentReleases: defineTable({
    id: v.string(),
    platform: v.union(v.literal("ios")),
    channel: v.union(
      v.literal("development"),
      v.literal("staging"),
      v.literal("production"),
    ),
    version: v.string(),
    unityVersion: v.string(),
    catalogUrl: v.string(),
    hashUrl: v.string(),
    baseUrl: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("published"),
      v.literal("archived"),
    ),
    createdAt: v.string(),
    publishedAt: v.optional(v.string()),
  })
    .index("by_platform_channel", ["platform", "channel"])
    .index("by_platform_channel_status", ["platform", "channel", "status"]),
  events: defineTable({
    eventId: v.string(),
    familyId: v.string(),
    kind: v.string(),
    occurredAt: v.string(),
    childId: v.optional(v.string()),
    ownerScopeType: v.optional(
      v.union(v.literal("child"), v.literal("family_shared")),
    ),
    ownerScopeId: v.optional(v.string()),
    localDate: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
    payload: v.any(),
  })
    .index("by_event_id", ["eventId"])
    .index("by_family", ["familyId"])
    .index("by_family_kind", ["familyId", "kind"])
    .index("by_family_child", ["familyId", "childId"])
    .index("by_family_idempotency", ["familyId", "idempotencyKey"]),
});

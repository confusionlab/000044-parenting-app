import {
  actionDefinitionSchema,
  aiPersonalizationProfileSchema,
  catalogCategorySchema,
  childProfileSchema,
  domainEventSchema,
  familyInviteSchema,
  familyMembershipSchema,
  familySchema,
  pointTypeSchema,
  privateImageMediaSchema,
  resolvedPrivateImageMediaSchema,
  questDefinitionSchema,
  questQueueEntrySchema,
  ticketDefinitionSchema,
  worldPersonalizationProfileSchema,
  worldParameterValueSchema,
  type ActionDefinition,
  type AiPersonalizationProfile,
  type CatalogCategory,
  type ChildProfile,
  type DomainEvent,
  type Family,
  type FamilyInvite,
  type FamilyMembership,
  type PointType,
  type PrivateImageMedia,
  type QuestDefinition,
  type QuestQueueEntry,
  type ResolvedPrivateImageMedia,
  type TicketDefinition,
  type WorldPersonalizationProfile,
  type WorldParameterValue,
} from "@repo/domain";
import { parseJsonSafely } from "./security";

export function asFamily(doc: Record<string, unknown>): Family {
  return familySchema.parse(doc);
}

export function asMembership(doc: Record<string, unknown>): FamilyMembership {
  return familyMembershipSchema.parse(doc);
}

export function asInvite(doc: Record<string, unknown>): FamilyInvite {
  return familyInviteSchema.parse({
    ...doc,
    email: doc.email ?? null,
    acceptedAt: doc.acceptedAt ?? null,
  });
}

export function asChild(doc: Record<string, unknown>): ChildProfile {
  return childProfileSchema.parse(doc);
}

export function asCategory(doc: Record<string, unknown>): CatalogCategory {
  return catalogCategorySchema.parse({
    ...doc,
    parentCategoryId: doc.parentCategoryId ?? null,
  });
}

export function asPointType(doc: Record<string, unknown>): PointType {
  return pointTypeSchema.parse(doc);
}

export function asActionDefinition(
  doc: Record<string, unknown>,
): ActionDefinition {
  return actionDefinitionSchema.parse({
    ...doc,
    categoryId: doc.categoryId ?? null,
    rateLimitPolicy: parseJsonSafely(doc.rateLimitPolicyJson as string, {
      type: "none",
    }),
  });
}

export function asTicketDefinition(
  doc: Record<string, unknown>,
): TicketDefinition {
  return ticketDefinitionSchema.parse({
    ...doc,
    categoryId: doc.categoryId ?? null,
    rateLimitPolicy: parseJsonSafely(doc.rateLimitPolicyJson as string, {
      type: "none",
    }),
  });
}

export function asQuestDefinition(
  doc: Record<string, unknown>,
): QuestDefinition {
  return questDefinitionSchema.parse({
    ...doc,
    templateParams: parseJsonSafely(doc.templateParamsJson as string, {}),
    preferredTheme: doc.preferredTheme ?? null,
  });
}

export function asQuestQueueEntry(
  doc: Record<string, unknown>,
): QuestQueueEntry {
  return questQueueEntrySchema.parse({
    ...doc,
    assignedUnlockDefinitionId: doc.assignedUnlockDefinitionId,
    manualPriorityOverride: doc.manualPriorityOverride ?? null,
    activatedAt: doc.activatedAt ?? null,
  });
}

export function asAiProfile(
  doc: Record<string, unknown>,
): AiPersonalizationProfile {
  return aiPersonalizationProfileSchema.parse({
    id: doc.id,
    familyId: doc.familyId,
    tonePrefs: parseJsonSafely(doc.tonePrefsJson as string, []),
    communicationPrefs: parseJsonSafely(
      doc.communicationPrefsJson as string,
      [],
    ),
    childContext: parseJsonSafely(doc.childContextJson as string, []),
    specialDays: parseJsonSafely(doc.specialDaysJson as string, []),
    safetyStatus: doc.safetyStatus,
    updatedAt: doc.updatedAt,
  });
}

export function asWorldProfile(
  doc: Record<string, unknown>,
): WorldPersonalizationProfile {
  return worldPersonalizationProfileSchema.parse({
    id: doc.id,
    familyId: doc.familyId,
    themedPreferences: parseJsonSafely(doc.themedPreferencesJson as string, []),
    textInputs: parseJsonSafely(doc.textInputsJson as string, []),
    imageAssetRefs: parseJsonSafely(doc.imageAssetRefsJson as string, []),
    updatedAt: doc.updatedAt,
  });
}

export function asWorldParameterValue(
  doc: Record<string, unknown>,
): WorldParameterValue {
  return worldParameterValueSchema.parse(doc);
}

export function asPrivateImageMedia(
  doc: Record<string, unknown>,
): PrivateImageMedia {
  return privateImageMediaSchema.parse({
    ...doc,
    storageId: String(doc.storageId),
    deletedAt: doc.deletedAt ?? null,
  });
}

export function asResolvedPrivateImageMedia(
  doc: Record<string, unknown>,
): ResolvedPrivateImageMedia {
  return resolvedPrivateImageMediaSchema.parse({
    ...doc,
    storageId: String(doc.storageId),
    deletedAt: doc.deletedAt ?? null,
    url: doc.url ?? null,
  });
}

export function asEvent(doc: { payload: unknown }): DomainEvent {
  return domainEventSchema.parse(doc.payload);
}

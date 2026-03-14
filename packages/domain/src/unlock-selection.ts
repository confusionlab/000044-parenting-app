import type { Quest, UnlockDefinition } from "./schemas";

export function compareUnlockDefinitions(
  left: UnlockDefinition,
  right: UnlockDefinition,
): number {
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }
  return left.id.localeCompare(right.id);
}

export function selectNextUnlockDefinitionId(
  quest: Pick<Quest, "id" | "ownerScopeType" | "preferredTheme">,
  unlockDefinitions: readonly UnlockDefinition[],
  reservedUnlockIds: ReadonlySet<string>,
): string | null {
  const eligible = unlockDefinitions
    .filter(
      (unlock) =>
        unlock.status === "active" &&
        unlock.ownerScopeType === quest.ownerScopeType,
    )
    .sort(compareUnlockDefinitions);

  const themedEligible =
    quest.preferredTheme === null
      ? eligible
      : eligible.filter((unlock) => unlock.theme === quest.preferredTheme);

  const findFirstAvailable = (candidates: UnlockDefinition[]) => {
    for (const unlock of candidates) {
      if (reservedUnlockIds.has(unlock.id)) {
        continue;
      }
      if (
        unlock.requiresUnlockIds.some(
          (unlockId) => !reservedUnlockIds.has(unlockId),
        )
      ) {
        continue;
      }
      return unlock.id;
    }
    return null;
  };

  return (
    findFirstAvailable(themedEligible) ?? findFirstAvailable(eligible)
  );
}

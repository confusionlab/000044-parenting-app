namespace ConfusionLab.Grow.Runtime
{
    public enum OwnerScopeType
    {
        Child = 0,
        FamilyShared = 1,
    }

    internal static class OwnerScopeTypeExtensions
    {
        public static string ToScopeKey(this OwnerScopeType scopeType)
        {
            return scopeType == OwnerScopeType.FamilyShared ? "family_shared" : "child";
        }

        public static string ResolveOwnerScopeId(
            this OwnerScopeType scopeType,
            SnapshotStore snapshotStore,
            string ownerScopeIdOverride)
        {
            if (!string.IsNullOrWhiteSpace(ownerScopeIdOverride))
            {
                return ownerScopeIdOverride;
            }

            if (snapshotStore == null)
            {
                return string.Empty;
            }

            return scopeType == OwnerScopeType.FamilyShared
                ? snapshotStore.FamilyId
                : snapshotStore.ChildId;
        }

        public static string ResolveOwnerScopeId(
            this OwnerScopeType scopeType,
            string familyId,
            string childId,
            string ownerScopeIdOverride)
        {
            if (!string.IsNullOrWhiteSpace(ownerScopeIdOverride))
            {
                return ownerScopeIdOverride;
            }

            return scopeType == OwnerScopeType.FamilyShared
                ? familyId ?? string.Empty
                : childId ?? string.Empty;
        }
    }
}

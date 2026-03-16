namespace ConfusionLab.Grow.Runtime
{
    public enum GrowOwnerScopeType
    {
        Child = 0,
        FamilyShared = 1,
    }

    internal static class GrowOwnerScopeTypeExtensions
    {
        public static string ToScopeKey(this GrowOwnerScopeType scopeType)
        {
            return scopeType == GrowOwnerScopeType.FamilyShared ? "family_shared" : "child";
        }

        public static string ResolveOwnerScopeId(
            this GrowOwnerScopeType scopeType,
            GrowSnapshotStore snapshotStore,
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

            return scopeType == GrowOwnerScopeType.FamilyShared
                ? snapshotStore.FamilyId
                : snapshotStore.ChildId;
        }
    }
}

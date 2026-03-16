using System;

namespace ConfusionLab.Grow.Runtime
{
    [Serializable]
    public sealed class GrowBootstrapSeed
    {
        public string familyId = string.Empty;
        public string childId = string.Empty;
        public string childName = string.Empty;
        public string releaseChannel = string.Empty;
        public string contentVersion = string.Empty;
        public string generatedAt = string.Empty;
        public string rawBootstrapJSON = string.Empty;
    }
}

using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class GrowChildBootstrapEnvelope
    {
        [JsonProperty("launchContext")]
        public GrowChildLaunchContext LaunchContext { get; set; } = new GrowChildLaunchContext();

        [JsonProperty("snapshot")]
        public GrowChildSnapshot Snapshot { get; set; } = new GrowChildSnapshot();
    }

    public sealed class GrowChildLaunchContext
    {
        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("childId")]
        public string ChildId { get; set; } = string.Empty;

        [JsonProperty("platform")]
        public string Platform { get; set; } = string.Empty;

        [JsonProperty("channel")]
        public string Channel { get; set; } = string.Empty;

        [JsonProperty("launchedAt")]
        public string LaunchedAt { get; set; } = string.Empty;
    }

    public sealed class GrowChildSnapshot
    {
        [JsonProperty("family")]
        public GrowFamilySnapshot Family { get; set; } = new GrowFamilySnapshot();

        [JsonProperty("child")]
        public GrowChildProfileSnapshot Child { get; set; } = new GrowChildProfileSnapshot();

        [JsonProperty("pointTypes")]
        public List<GrowPointTypeSnapshot> PointTypes { get; set; } = new List<GrowPointTypeSnapshot>();

        [JsonProperty("balances")]
        public Dictionary<string, int> Balances { get; set; } = new Dictionary<string, int>();

        [JsonProperty("todayPointsSummary")]
        public GrowTodayPointsSummarySnapshot TodayPointsSummary { get; set; } = new GrowTodayPointsSummarySnapshot();

        [JsonProperty("unlockedIds")]
        public List<string> UnlockedIds { get; set; } = new List<string>();

        [JsonProperty("sharedUnlockedIds")]
        public List<string> SharedUnlockedIds { get; set; } = new List<string>();

        [JsonProperty("recentActivity")]
        public List<GrowActivityEntrySnapshot> RecentActivity { get; set; } = new List<GrowActivityEntrySnapshot>();

        [JsonProperty("activeQuests")]
        public List<GrowQuestProgressSnapshot> ActiveQuests { get; set; } = new List<GrowQuestProgressSnapshot>();

        [JsonProperty("plannedQuests")]
        public List<GrowQuestBookEntrySnapshot> PlannedQuests { get; set; } = new List<GrowQuestBookEntrySnapshot>();

        [JsonProperty("completedQuests")]
        public List<GrowQuestBookEntrySnapshot> CompletedQuests { get; set; } = new List<GrowQuestBookEntrySnapshot>();

        [JsonProperty("canceledQuests")]
        public List<GrowQuestBookEntrySnapshot> CanceledQuests { get; set; } = new List<GrowQuestBookEntrySnapshot>();

        [JsonProperty("availableActions")]
        public List<GrowActionCatalogEntrySnapshot> AvailableActions { get; set; } = new List<GrowActionCatalogEntrySnapshot>();

        [JsonProperty("ticketCatalog")]
        public List<GrowTicketCatalogEntrySnapshot> TicketCatalog { get; set; } = new List<GrowTicketCatalogEntrySnapshot>();

        [JsonProperty("worldStates")]
        public List<GrowWorldStateSnapshot> WorldStates { get; set; } = new List<GrowWorldStateSnapshot>();

        [JsonProperty("worldParameterValues")]
        public List<GrowWorldParameterValueSnapshot> WorldParameterValues { get; set; } = new List<GrowWorldParameterValueSnapshot>();

        [JsonProperty("aiProfile")]
        public GrowAiProfileSnapshot AiProfile { get; set; }

        [JsonProperty("contentRelease")]
        public GrowContentReleaseSnapshot ContentRelease { get; set; }

        [JsonProperty("generatedAt")]
        public string GeneratedAt { get; set; } = string.Empty;
    }

    public sealed class GrowFamilySnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("timezone")]
        public string Timezone { get; set; } = string.Empty;

        [JsonProperty("activeConfigVersionId")]
        public string ActiveConfigVersionId { get; set; }

        [JsonProperty("createdAt")]
        public string CreatedAt { get; set; } = string.Empty;
    }

    public sealed class GrowChildProfileSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("colorHex")]
        public string ColorHex { get; set; } = string.Empty;

        [JsonProperty("avatarEmoji")]
        public string AvatarEmoji { get; set; } = string.Empty;

        [JsonProperty("selectedCharacterId")]
        public string SelectedCharacterId { get; set; } = string.Empty;

        [JsonProperty("characterDisplayName")]
        public string CharacterDisplayName { get; set; } = string.Empty;

        [JsonProperty("createdAt")]
        public string CreatedAt { get; set; } = string.Empty;

        [JsonProperty("sortOrder")]
        public int SortOrder { get; set; }
    }

    public sealed class GrowPointTypeSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("icon")]
        public string Icon { get; set; } = string.Empty;

        [JsonProperty("status")]
        public string Status { get; set; } = string.Empty;

        [JsonProperty("sortOrder")]
        public int SortOrder { get; set; }
    }

    public sealed class GrowPointSummarySnapshot
    {
        [JsonProperty("pointTypeId")]
        public string PointTypeId { get; set; } = string.Empty;

        [JsonProperty("pointTypeName")]
        public string PointTypeName { get; set; } = string.Empty;

        [JsonProperty("amount")]
        public int Amount { get; set; }
    }

    public sealed class GrowTodayPointsSummarySnapshot
    {
        [JsonProperty("total")]
        public int Total { get; set; }

        [JsonProperty("byPointType")]
        public List<GrowPointSummarySnapshot> ByPointType { get; set; } = new List<GrowPointSummarySnapshot>();

        [JsonProperty("featured")]
        public GrowPointSummarySnapshot Featured { get; set; }
    }

    public sealed class GrowActivityEntrySnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("childId")]
        public string ChildId { get; set; } = string.Empty;

        [JsonProperty("occurredAt")]
        public string OccurredAt { get; set; } = string.Empty;

        [JsonProperty("title")]
        public string Title { get; set; } = string.Empty;

        [JsonProperty("subtitle")]
        public string Subtitle { get; set; } = string.Empty;

        [JsonProperty("kind")]
        public string Kind { get; set; } = string.Empty;
    }

    public sealed class GrowQuestProgressSnapshot
    {
        [JsonProperty("questId")]
        public string QuestId { get; set; } = string.Empty;

        [JsonProperty("ownerScopeType")]
        public string OwnerScopeType { get; set; } = string.Empty;

        [JsonProperty("ownerScopeId")]
        public string OwnerScopeId { get; set; } = string.Empty;

        [JsonProperty("currentValue")]
        public int CurrentValue { get; set; }

        [JsonProperty("targetValue")]
        public int TargetValue { get; set; }

        [JsonProperty("isCompleted")]
        public bool IsCompleted { get; set; }

        [JsonProperty("activatedAt")]
        public string ActivatedAt { get; set; } = string.Empty;

        [JsonProperty("questName")]
        public string QuestName { get; set; } = string.Empty;

        [JsonProperty("challengeLabel")]
        public string ChallengeLabel { get; set; } = string.Empty;

        [JsonProperty("progressLabel")]
        public string ProgressLabel { get; set; } = string.Empty;

        [JsonProperty("unlockDefinitionId")]
        public string UnlockDefinitionId { get; set; }

        [JsonProperty("unlockName")]
        public string UnlockName { get; set; }
    }

    public sealed class GrowQuestBookEntrySnapshot
    {
        [JsonProperty("questId")]
        public string QuestId { get; set; } = string.Empty;

        [JsonProperty("ownerScopeType")]
        public string OwnerScopeType { get; set; } = string.Empty;

        [JsonProperty("ownerScopeId")]
        public string OwnerScopeId { get; set; } = string.Empty;

        [JsonProperty("queuePosition")]
        public int QueuePosition { get; set; }

        [JsonProperty("state")]
        public string State { get; set; } = string.Empty;

        [JsonProperty("questName")]
        public string QuestName { get; set; } = string.Empty;

        [JsonProperty("currentValue")]
        public int CurrentValue { get; set; }

        [JsonProperty("targetValue")]
        public int TargetValue { get; set; }

        [JsonProperty("progressLabel")]
        public string ProgressLabel { get; set; } = string.Empty;

        [JsonProperty("activatedAt")]
        public string ActivatedAt { get; set; }

        [JsonProperty("completedAt")]
        public string CompletedAt { get; set; }

        [JsonProperty("unlockDefinitionId")]
        public string UnlockDefinitionId { get; set; }

        [JsonProperty("unlockName")]
        public string UnlockName { get; set; }
    }

    public sealed class GrowRateLimitSnapshot
    {
        [JsonProperty("allowed")]
        public bool Allowed { get; set; }

        [JsonProperty("nextAvailableAt")]
        public string NextAvailableAt { get; set; }

        [JsonProperty("windowUsage")]
        public int WindowUsage { get; set; }
    }

    public sealed class GrowActionCatalogEntrySnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("pointTypeId")]
        public string PointTypeId { get; set; } = string.Empty;

        [JsonProperty("pointsAwarded")]
        public int PointsAwarded { get; set; }

        [JsonProperty("categoryId")]
        public string CategoryId { get; set; }

        [JsonProperty("rateLimitPolicy")]
        public JToken RateLimitPolicy { get; set; }

        [JsonProperty("status")]
        public string Status { get; set; } = string.Empty;

        [JsonProperty("sortOrder")]
        public int SortOrder { get; set; }

        [JsonProperty("availability")]
        public GrowRateLimitSnapshot Availability { get; set; } = new GrowRateLimitSnapshot();
    }

    public sealed class GrowTicketCatalogEntrySnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("pointTypeId")]
        public string PointTypeId { get; set; } = string.Empty;

        [JsonProperty("costPoints")]
        public int CostPoints { get; set; }

        [JsonProperty("categoryId")]
        public string CategoryId { get; set; }

        [JsonProperty("rateLimitPolicy")]
        public JToken RateLimitPolicy { get; set; }

        [JsonProperty("status")]
        public string Status { get; set; } = string.Empty;

        [JsonProperty("sortOrder")]
        public int SortOrder { get; set; }

        [JsonProperty("affordable")]
        public bool Affordable { get; set; }

        [JsonProperty("availability")]
        public GrowRateLimitSnapshot Availability { get; set; } = new GrowRateLimitSnapshot();
    }

    public sealed class GrowWorldStateSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("ownerScopeType")]
        public string OwnerScopeType { get; set; } = string.Empty;

        [JsonProperty("ownerScopeId")]
        public string OwnerScopeId { get; set; } = string.Empty;

        [JsonProperty("worldId")]
        public string WorldId { get; set; } = string.Empty;

        [JsonProperty("contentRevision")]
        public string ContentRevision { get; set; } = string.Empty;

        [JsonProperty("state")]
        public JObject State { get; set; } = new JObject();

        [JsonProperty("updatedAt")]
        public string UpdatedAt { get; set; } = string.Empty;
    }

    public sealed class GrowWorldParameterValueSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("ownerScopeType")]
        public string OwnerScopeType { get; set; } = string.Empty;

        [JsonProperty("ownerScopeId")]
        public string OwnerScopeId { get; set; } = string.Empty;

        [JsonProperty("parameterKey")]
        public string ParameterKey { get; set; } = string.Empty;

        [JsonProperty("value")]
        public JToken Value { get; set; }

        [JsonProperty("updatedAt")]
        public string UpdatedAt { get; set; } = string.Empty;
    }

    public sealed class GrowAiProfileSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("tonePrefs")]
        public List<string> TonePrefs { get; set; } = new List<string>();

        [JsonProperty("communicationPrefs")]
        public List<string> CommunicationPrefs { get; set; } = new List<string>();

        [JsonProperty("childContext")]
        public List<string> ChildContext { get; set; } = new List<string>();

        [JsonProperty("specialDays")]
        public List<GrowSpecialDaySnapshot> SpecialDays { get; set; } = new List<GrowSpecialDaySnapshot>();

        [JsonProperty("safetyStatus")]
        public string SafetyStatus { get; set; } = string.Empty;

        [JsonProperty("updatedAt")]
        public string UpdatedAt { get; set; } = string.Empty;
    }

    public sealed class GrowSpecialDaySnapshot
    {
        [JsonProperty("label")]
        public string Label { get; set; } = string.Empty;

        [JsonProperty("date")]
        public string Date { get; set; } = string.Empty;
    }

    public sealed class GrowContentReleaseSnapshot
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("platform")]
        public string Platform { get; set; } = string.Empty;

        [JsonProperty("channel")]
        public string Channel { get; set; } = string.Empty;

        [JsonProperty("version")]
        public string Version { get; set; } = string.Empty;

        [JsonProperty("unityVersion")]
        public string UnityVersion { get; set; } = string.Empty;

        [JsonProperty("catalogUrl")]
        public string CatalogUrl { get; set; } = string.Empty;

        [JsonProperty("hashUrl")]
        public string HashUrl { get; set; } = string.Empty;

        [JsonProperty("baseUrl")]
        public string BaseUrl { get; set; } = string.Empty;

        [JsonProperty("status")]
        public string Status { get; set; } = string.Empty;

        [JsonProperty("createdAt")]
        public string CreatedAt { get; set; } = string.Empty;

        [JsonProperty("publishedAt")]
        public string PublishedAt { get; set; }
    }
}

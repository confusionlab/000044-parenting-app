using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class ChildBootstrapEnvelope
    {
        [JsonProperty("launchContext")]
        public ChildLaunchContext LaunchContext { get; set; } = new ChildLaunchContext();

        [JsonProperty("snapshot")]
        public ChildSnapshot Snapshot { get; set; } = new ChildSnapshot();
    }

    public sealed class ChildLaunchContext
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

    public sealed class ChildSnapshot
    {
        [JsonProperty("family")]
        public FamilySnapshot Family { get; set; } = new FamilySnapshot();

        [JsonProperty("child")]
        public ChildProfileSnapshot Child { get; set; } = new ChildProfileSnapshot();

        [JsonProperty("pointTypes")]
        public List<PointTypeSnapshot> PointTypes { get; set; } = new List<PointTypeSnapshot>();

        [JsonProperty("balances")]
        public Dictionary<string, int> Balances { get; set; } = new Dictionary<string, int>();

        [JsonProperty("todayPointsSummary")]
        public TodayPointsSummarySnapshot TodayPointsSummary { get; set; } = new TodayPointsSummarySnapshot();

        [JsonProperty("unlockedIds")]
        public List<string> UnlockedIds { get; set; } = new List<string>();

        [JsonProperty("sharedUnlockedIds")]
        public List<string> SharedUnlockedIds { get; set; } = new List<string>();

        [JsonProperty("recentActivity")]
        public List<ActivityEntrySnapshot> RecentActivity { get; set; } = new List<ActivityEntrySnapshot>();

        [JsonProperty("activeQuests")]
        public List<QuestProgressSnapshot> ActiveQuests { get; set; } = new List<QuestProgressSnapshot>();

        [JsonProperty("plannedQuests")]
        public List<QuestBookEntrySnapshot> PlannedQuests { get; set; } = new List<QuestBookEntrySnapshot>();

        [JsonProperty("completedQuests")]
        public List<QuestBookEntrySnapshot> CompletedQuests { get; set; } = new List<QuestBookEntrySnapshot>();

        [JsonProperty("canceledQuests")]
        public List<QuestBookEntrySnapshot> CanceledQuests { get; set; } = new List<QuestBookEntrySnapshot>();

        [JsonProperty("availableActions")]
        public List<ActionCatalogEntrySnapshot> AvailableActions { get; set; } = new List<ActionCatalogEntrySnapshot>();

        [JsonProperty("ticketCatalog")]
        public List<TicketCatalogEntrySnapshot> TicketCatalog { get; set; } = new List<TicketCatalogEntrySnapshot>();

        [JsonProperty("worldStates")]
        public List<WorldStateSnapshot> WorldStates { get; set; } = new List<WorldStateSnapshot>();

        [JsonProperty("worldParameterValues")]
        public List<WorldParameterValueSnapshot> WorldParameterValues { get; set; } = new List<WorldParameterValueSnapshot>();

        [JsonProperty("aiProfile")]
        public AiProfileSnapshot AiProfile { get; set; }

        [JsonProperty("contentRelease")]
        public ContentReleaseSnapshot ContentRelease { get; set; }

        [JsonProperty("generatedAt")]
        public string GeneratedAt { get; set; } = string.Empty;
    }

    public sealed class FamilySnapshot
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

    public sealed class ChildProfileSnapshot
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

    public sealed class PointTypeSnapshot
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

    public sealed class PointSummarySnapshot
    {
        [JsonProperty("pointTypeId")]
        public string PointTypeId { get; set; } = string.Empty;

        [JsonProperty("pointTypeName")]
        public string PointTypeName { get; set; } = string.Empty;

        [JsonProperty("amount")]
        public int Amount { get; set; }
    }

    public sealed class TodayPointsSummarySnapshot
    {
        [JsonProperty("total")]
        public int Total { get; set; }

        [JsonProperty("byPointType")]
        public List<PointSummarySnapshot> ByPointType { get; set; } = new List<PointSummarySnapshot>();

        [JsonProperty("featured")]
        public PointSummarySnapshot Featured { get; set; }
    }

    public sealed class ActivityEntrySnapshot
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

    public sealed class QuestProgressSnapshot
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

    public sealed class QuestBookEntrySnapshot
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

    public sealed class RateLimitSnapshot
    {
        [JsonProperty("allowed")]
        public bool Allowed { get; set; }

        [JsonProperty("nextAvailableAt")]
        public string NextAvailableAt { get; set; }

        [JsonProperty("windowUsage")]
        public int WindowUsage { get; set; }
    }

    public sealed class ActionCatalogEntrySnapshot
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
        public RateLimitSnapshot Availability { get; set; } = new RateLimitSnapshot();
    }

    public sealed class TicketCatalogEntrySnapshot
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
        public RateLimitSnapshot Availability { get; set; } = new RateLimitSnapshot();
    }

    public sealed class WorldStateSnapshot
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

    public sealed class WorldParameterValueSnapshot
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

    public sealed class AiProfileSnapshot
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
        public List<SpecialDaySnapshot> SpecialDays { get; set; } = new List<SpecialDaySnapshot>();

        [JsonProperty("safetyStatus")]
        public string SafetyStatus { get; set; } = string.Empty;

        [JsonProperty("updatedAt")]
        public string UpdatedAt { get; set; } = string.Empty;
    }

    public sealed class SpecialDaySnapshot
    {
        [JsonProperty("label")]
        public string Label { get; set; } = string.Empty;

        [JsonProperty("date")]
        public string Date { get; set; } = string.Empty;
    }

    public sealed class ContentReleaseSnapshot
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

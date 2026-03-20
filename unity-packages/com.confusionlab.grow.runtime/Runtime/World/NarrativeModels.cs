using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class AiBeatContextPayload
    {
        [JsonProperty("version")]
        public string Version { get; set; } = "v1";

        [JsonProperty("familyId")]
        public string FamilyId { get; set; } = string.Empty;

        [JsonProperty("childId")]
        public string ChildId { get; set; } = string.Empty;

        [JsonProperty("childName")]
        public string ChildName { get; set; } = string.Empty;

        [JsonProperty("selectedCharacterId")]
        public string SelectedCharacterId { get; set; } = string.Empty;

        [JsonProperty("characterVariables")]
        public Dictionary<string, string> CharacterVariables { get; set; } = new Dictionary<string, string>();

        [JsonProperty("worldId")]
        public string WorldId { get; set; }

        [JsonProperty("prefabId")]
        public string PrefabId { get; set; }

        [JsonProperty("occasion")]
        public string Occasion { get; set; } = string.Empty;

        [JsonProperty("activeQuestCount")]
        public int ActiveQuestCount { get; set; }

        [JsonProperty("hasAnyPointsToday")]
        public bool HasAnyPointsToday { get; set; }

        [JsonProperty("totalPointsToday")]
        public int TotalPointsToday { get; set; }

        [JsonProperty("pointsBreakdownToday")]
        public string PointsBreakdownToday { get; set; } = string.Empty;

        [JsonProperty("latestActionName")]
        public string LatestActionName { get; set; }

        [JsonProperty("recentActionNames")]
        public List<string> RecentActionNames { get; set; } = new List<string>();

        [JsonProperty("recentUnlockName")]
        public string RecentUnlockName { get; set; }
    }

    public sealed class AiLineResultPayload
    {
        [JsonProperty("requestId")]
        public string RequestId { get; set; } = string.Empty;

        [JsonProperty("success")]
        public bool Success { get; set; }

        [JsonProperty("line")]
        public string Line { get; set; }

        [JsonProperty("error")]
        public string Error { get; set; }
    }

    internal sealed class AuthoredGameWorldContent
    {
        [JsonProperty("prefabs")]
        public List<AuthoredPrefabDefinition> Prefabs { get; set; } = new List<AuthoredPrefabDefinition>();

        [JsonProperty("characters")]
        public List<AuthoredCharacterDefinition> Characters { get; set; } = new List<AuthoredCharacterDefinition>();

        [JsonProperty("scripts")]
        public List<AuthoredMainCharacterScriptDefinition> Scripts { get; set; } = new List<AuthoredMainCharacterScriptDefinition>();
    }

    internal sealed class AuthoredPrefabDefinition
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("interactionScript")]
        public AuthoredPrefabInteractionScriptDefinition InteractionScript { get; set; }
    }

    internal sealed class AuthoredCharacterDefinition
    {
        [JsonProperty("id")]
        public string Id { get; set; } = string.Empty;

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("ui")]
        public AuthoredCharacterUiDefinition Ui { get; set; } = new AuthoredCharacterUiDefinition();

        [JsonProperty("scriptVariables")]
        public Dictionary<string, string> ScriptVariables { get; set; } = new Dictionary<string, string>();
    }

    internal sealed class AuthoredCharacterUiDefinition
    {
        [JsonProperty("speechBubbleTone")]
        public string SpeechBubbleTone { get; set; } = "sunny";
    }

    internal sealed class AuthoredMainCharacterScriptDefinition : AuthoredScriptDefinition
    {
        [JsonProperty("occasion")]
        public string Occasion { get; set; } = string.Empty;
    }

    internal sealed class AuthoredPrefabInteractionScriptDefinition : AuthoredScriptDefinition
    {
    }

    internal class AuthoredScriptDefinition
    {
        [JsonProperty("entryBeatId")]
        public string EntryBeatId { get; set; } = string.Empty;

        [JsonProperty("beats")]
        public List<JObject> Beats { get; set; } = new List<JObject>();
    }
}

using System;
using System.Collections.Generic;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class GrowSnapshotStore : MonoBehaviour
    {
        public static GrowSnapshotStore Instance { get; private set; }

        [SerializeField] private GrowBootstrapController bootstrapController;

        public GrowChildBootstrapEnvelope CurrentBootstrap { get; private set; }
        public GrowChildSnapshot CurrentSnapshot => CurrentBootstrap?.Snapshot;
        public bool IsReady => CurrentBootstrap != null;
        public string FamilyId => CurrentBootstrap?.LaunchContext?.FamilyId ?? string.Empty;
        public string ChildId => CurrentBootstrap?.LaunchContext?.ChildId ?? string.Empty;
        public GrowFamilySnapshot Family => CurrentSnapshot?.Family;
        public GrowChildProfileSnapshot Child => CurrentSnapshot?.Child;

        public event Action<GrowChildBootstrapEnvelope> SnapshotChanged;

        private readonly Dictionary<string, GrowWorldStateSnapshot> worldStateByKey = new Dictionary<string, GrowWorldStateSnapshot>();
        private readonly Dictionary<string, GrowWorldParameterValueSnapshot> worldParameterByKey = new Dictionary<string, GrowWorldParameterValueSnapshot>();
        private readonly Dictionary<string, GrowTicketCatalogEntrySnapshot> ticketById = new Dictionary<string, GrowTicketCatalogEntrySnapshot>();
        private readonly Dictionary<string, GrowActionCatalogEntrySnapshot> actionById = new Dictionary<string, GrowActionCatalogEntrySnapshot>();
        private readonly HashSet<string> unlockedIds = new HashSet<string>();
        private readonly HashSet<string> sharedUnlockedIds = new HashSet<string>();

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            gameObject.name = "GrowSnapshotStore";
            DontDestroyOnLoad(gameObject);
        }

        private void OnEnable()
        {
            AttachBootstrapController();
        }

        private void Start()
        {
            AttachBootstrapController();
        }

        private void OnDisable()
        {
            if (bootstrapController != null)
            {
                bootstrapController.BootstrapLoaded -= HandleBootstrapLoaded;
            }
        }

        private void OnDestroy()
        {
            if (bootstrapController != null)
            {
                bootstrapController.BootstrapLoaded -= HandleBootstrapLoaded;
            }

            if (Instance == this)
            {
                Instance = null;
            }
        }

        public bool HasUnlock(string unlockId, bool includeSharedUnlocks = true)
        {
            return unlockedIds.Contains(unlockId) ||
                (includeSharedUnlocks && sharedUnlockedIds.Contains(unlockId));
        }

        public int GetBalance(string pointTypeId)
        {
            if (CurrentSnapshot == null || string.IsNullOrWhiteSpace(pointTypeId))
            {
                return 0;
            }

            return CurrentSnapshot.Balances.TryGetValue(pointTypeId, out var amount) ? amount : 0;
        }

        public bool CanAffordTicket(string ticketDefinitionId)
        {
            if (!ticketById.TryGetValue(ticketDefinitionId, out var ticket))
            {
                return false;
            }

            return ticket.Affordable || GetBalance(ticket.PointTypeId) >= ticket.CostPoints;
        }

        public bool TryGetTicket(string ticketDefinitionId, out GrowTicketCatalogEntrySnapshot ticket)
        {
            return ticketById.TryGetValue(ticketDefinitionId, out ticket);
        }

        public bool TryGetAction(string actionDefinitionId, out GrowActionCatalogEntrySnapshot action)
        {
            return actionById.TryGetValue(actionDefinitionId, out action);
        }

        public bool TryGetWorldState(string ownerScopeType, string ownerScopeId, string worldId, out GrowWorldStateSnapshot worldState)
        {
            return worldStateByKey.TryGetValue(BuildOwnerScopedKey(ownerScopeType, ownerScopeId, worldId), out worldState);
        }

        public bool TryGetChildWorldState(string worldId, out GrowWorldStateSnapshot worldState)
        {
            return TryGetWorldState("child", ChildId, worldId, out worldState);
        }

        public bool TryGetFamilyWorldState(string worldId, out GrowWorldStateSnapshot worldState)
        {
            return TryGetWorldState("family_shared", FamilyId, worldId, out worldState);
        }

        public JObject GetWorldStateOrEmpty(string ownerScopeType, string ownerScopeId, string worldId)
        {
            return TryGetWorldState(ownerScopeType, ownerScopeId, worldId, out var worldState)
                ? (JObject)worldState.State.DeepClone()
                : new JObject();
        }

        public JObject GetChildWorldStateOrEmpty(string worldId)
        {
            return GetWorldStateOrEmpty("child", ChildId, worldId);
        }

        public JObject GetFamilyWorldStateOrEmpty(string worldId)
        {
            return GetWorldStateOrEmpty("family_shared", FamilyId, worldId);
        }

        public bool GetWorldStateBoolean(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string key,
            bool defaultValue = false)
        {
            var token = GetWorldStateToken(ownerScopeType, ownerScopeId, worldId, key);
            return token?.Type == JTokenType.Boolean ? token.Value<bool>() : defaultValue;
        }

        public float GetWorldStateNumber(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string key,
            float defaultValue = 0f)
        {
            var token = GetWorldStateToken(ownerScopeType, ownerScopeId, worldId, key);
            return token != null && (token.Type == JTokenType.Float || token.Type == JTokenType.Integer)
                ? token.Value<float>()
                : defaultValue;
        }

        public string GetWorldStateString(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string key,
            string defaultValue = "")
        {
            var token = GetWorldStateToken(ownerScopeType, ownerScopeId, worldId, key);
            return token?.Type == JTokenType.String ? token.Value<string>() ?? defaultValue : defaultValue;
        }

        public bool TryGetWorldParameter(string ownerScopeType, string ownerScopeId, string parameterKey, out GrowWorldParameterValueSnapshot parameter)
        {
            return worldParameterByKey.TryGetValue(BuildOwnerScopedKey(ownerScopeType, ownerScopeId, parameterKey), out parameter);
        }

        public JToken GetWorldParameterValueOrNull(string ownerScopeType, string ownerScopeId, string parameterKey)
        {
            return TryGetWorldParameter(ownerScopeType, ownerScopeId, parameterKey, out var parameter)
                ? parameter.Value?.DeepClone()
                : JValue.CreateNull();
        }

        public bool GetWorldParameterBoolean(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            bool defaultValue = false)
        {
            var token = GetWorldParameterValueOrNull(ownerScopeType, ownerScopeId, parameterKey);
            return token.Type == JTokenType.Boolean ? token.Value<bool>() : defaultValue;
        }

        public float GetWorldParameterNumber(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            float defaultValue = 0f)
        {
            var token = GetWorldParameterValueOrNull(ownerScopeType, ownerScopeId, parameterKey);
            return token.Type == JTokenType.Float || token.Type == JTokenType.Integer
                ? token.Value<float>()
                : defaultValue;
        }

        public string GetWorldParameterString(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            string defaultValue = "")
        {
            var token = GetWorldParameterValueOrNull(ownerScopeType, ownerScopeId, parameterKey);
            return token.Type == JTokenType.String ? token.Value<string>() ?? defaultValue : defaultValue;
        }

        public void RefreshSnapshot()
        {
            bootstrapController?.RefreshSnapshot();
        }

        public void RequestTicket(string ticketDefinitionId)
        {
            bootstrapController?.RequestTicket(ticketDefinitionId);
        }

        public void RequestActionCredit(string actionDefinitionId, string noteText = null)
        {
            bootstrapController?.RequestActionCredit(actionDefinitionId, noteText);
        }

        public void SaveChildWorldState(string worldId, string contentRevision, JObject state)
        {
            if (CurrentBootstrap == null)
            {
                return;
            }

            SaveWorldState(
                "child",
                CurrentBootstrap.LaunchContext.ChildId,
                worldId,
                contentRevision,
                state
            );
        }

        public void SaveFamilyWorldState(string worldId, string contentRevision, JObject state)
        {
            if (CurrentBootstrap == null)
            {
                return;
            }

            SaveWorldState(
                "family_shared",
                CurrentBootstrap.LaunchContext.FamilyId,
                worldId,
                contentRevision,
                state
            );
        }

        public void SaveWorldState(string ownerScopeType, string ownerScopeId, string worldId, string contentRevision, JObject state)
        {
            if (bootstrapController == null)
            {
                return;
            }

            ApplyLocalWorldState(ownerScopeType, ownerScopeId, worldId, contentRevision, state);
            bootstrapController.SaveWorldState(
                ownerScopeType,
                ownerScopeId,
                worldId,
                contentRevision,
                (state ?? new JObject()).ToString(Newtonsoft.Json.Formatting.None)
            );
        }

        public void SetChildWorldStateValue(string worldId, string contentRevision, string key, JToken value)
        {
            SetWorldStateValue("child", ChildId, worldId, contentRevision, key, value);
        }

        public void SetFamilyWorldStateValue(string worldId, string contentRevision, string key, JToken value)
        {
            SetWorldStateValue("family_shared", FamilyId, worldId, contentRevision, key, value);
        }

        public void SetWorldStateValue(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string contentRevision,
            string key,
            JToken value)
        {
            if (string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(key))
            {
                return;
            }

            var nextState = GetWorldStateOrEmpty(ownerScopeType, ownerScopeId, worldId);
            nextState[key] = value?.DeepClone() ?? JValue.CreateNull();
            SaveWorldState(ownerScopeType, ownerScopeId, worldId, contentRevision, nextState);
        }

        public void SetChildWorldParameter(string parameterKey, JToken value)
        {
            if (CurrentBootstrap == null)
            {
                return;
            }

            SetWorldParameter(
                "child",
                CurrentBootstrap.LaunchContext.ChildId,
                parameterKey,
                value
            );
        }

        public void SetFamilyWorldParameter(string parameterKey, JToken value)
        {
            if (CurrentBootstrap == null)
            {
                return;
            }

            SetWorldParameter(
                "family_shared",
                CurrentBootstrap.LaunchContext.FamilyId,
                parameterKey,
                value
            );
        }

        public void SetWorldParameter(string ownerScopeType, string ownerScopeId, string parameterKey, JToken value)
        {
            if (bootstrapController == null)
            {
                return;
            }

            ApplyLocalWorldParameter(ownerScopeType, ownerScopeId, parameterKey, value);
            bootstrapController.SetWorldParameter(
                ownerScopeType,
                ownerScopeId,
                parameterKey,
                (value ?? JValue.CreateNull()).ToString(Newtonsoft.Json.Formatting.None)
            );
        }

        private void AttachBootstrapController()
        {
            var nextController = bootstrapController != null
                ? bootstrapController
                : GrowBootstrapController.Instance != null
                    ? GrowBootstrapController.Instance
                    : FindFirstObjectByType<GrowBootstrapController>();

            if (nextController == null || nextController == bootstrapController)
            {
                if (bootstrapController != null && bootstrapController.CurrentBootstrap != null && CurrentBootstrap == null)
                {
                    HandleBootstrapLoaded(bootstrapController.CurrentBootstrap);
                }
                return;
            }

            if (bootstrapController != null)
            {
                bootstrapController.BootstrapLoaded -= HandleBootstrapLoaded;
            }

            bootstrapController = nextController;
            bootstrapController.BootstrapLoaded += HandleBootstrapLoaded;

            if (bootstrapController.CurrentBootstrap != null)
            {
                HandleBootstrapLoaded(bootstrapController.CurrentBootstrap);
            }
        }

        private void HandleBootstrapLoaded(GrowBootstrapSeed seed)
        {
            if (seed == null || string.IsNullOrWhiteSpace(seed.rawBootstrapJSON))
            {
                Debug.LogWarning("Grow bootstrap snapshot is empty.");
                return;
            }

            try
            {
                var bootstrap = JsonConvert.DeserializeObject<GrowChildBootstrapEnvelope>(seed.rawBootstrapJSON);
                if (bootstrap == null)
                {
                    Debug.LogError("Failed to deserialize Grow bootstrap snapshot.");
                    return;
                }

                CurrentBootstrap = bootstrap;
                RebuildIndexes(bootstrap);
                SnapshotChanged?.Invoke(bootstrap);
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to deserialize Grow bootstrap snapshot: " + error.Message);
            }
        }

        private JToken GetWorldStateToken(string ownerScopeType, string ownerScopeId, string worldId, string key)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                return null;
            }

            var state = GetWorldStateOrEmpty(ownerScopeType, ownerScopeId, worldId);
            return state.TryGetValue(key, out var value) ? value.DeepClone() : null;
        }

        private void ApplyLocalWorldState(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string contentRevision,
            JObject state)
        {
            if (CurrentBootstrap?.Snapshot == null || string.IsNullOrWhiteSpace(worldId))
            {
                return;
            }

            var now = DateTime.UtcNow.ToString("o");
            var clonedState = (state ?? new JObject()).DeepClone() as JObject ?? new JObject();
            var match = CurrentBootstrap.Snapshot.WorldStates.FindIndex(existing =>
                existing.OwnerScopeType == ownerScopeType &&
                existing.OwnerScopeId == ownerScopeId &&
                existing.WorldId == worldId
            );

            var nextSnapshot = match >= 0
                ? CurrentBootstrap.Snapshot.WorldStates[match]
                : new GrowWorldStateSnapshot
                {
                    Id = "local:" + BuildOwnerScopedKey(ownerScopeType, ownerScopeId, worldId),
                    OwnerScopeType = ownerScopeType ?? string.Empty,
                    OwnerScopeId = ownerScopeId ?? string.Empty,
                    WorldId = worldId ?? string.Empty,
                };

            nextSnapshot.ContentRevision = contentRevision ?? string.Empty;
            nextSnapshot.State = clonedState;
            nextSnapshot.UpdatedAt = now;

            if (match >= 0)
            {
                CurrentBootstrap.Snapshot.WorldStates[match] = nextSnapshot;
            }
            else
            {
                CurrentBootstrap.Snapshot.WorldStates.Add(nextSnapshot);
            }

            RebuildIndexes(CurrentBootstrap);
            SnapshotChanged?.Invoke(CurrentBootstrap);
        }

        private void ApplyLocalWorldParameter(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            JToken value)
        {
            if (CurrentBootstrap?.Snapshot == null || string.IsNullOrWhiteSpace(parameterKey))
            {
                return;
            }

            var now = DateTime.UtcNow.ToString("o");
            var clonedValue = value?.DeepClone() ?? JValue.CreateNull();
            var match = CurrentBootstrap.Snapshot.WorldParameterValues.FindIndex(existing =>
                existing.OwnerScopeType == ownerScopeType &&
                existing.OwnerScopeId == ownerScopeId &&
                existing.ParameterKey == parameterKey
            );

            var nextParameter = match >= 0
                ? CurrentBootstrap.Snapshot.WorldParameterValues[match]
                : new GrowWorldParameterValueSnapshot
                {
                    Id = "local:" + BuildOwnerScopedKey(ownerScopeType, ownerScopeId, parameterKey),
                    FamilyId = CurrentBootstrap.LaunchContext.FamilyId,
                    OwnerScopeType = ownerScopeType ?? string.Empty,
                    OwnerScopeId = ownerScopeId ?? string.Empty,
                    ParameterKey = parameterKey ?? string.Empty,
                };

            nextParameter.Value = clonedValue;
            nextParameter.UpdatedAt = now;

            if (match >= 0)
            {
                CurrentBootstrap.Snapshot.WorldParameterValues[match] = nextParameter;
            }
            else
            {
                CurrentBootstrap.Snapshot.WorldParameterValues.Add(nextParameter);
            }

            RebuildIndexes(CurrentBootstrap);
            SnapshotChanged?.Invoke(CurrentBootstrap);
        }

        private void RebuildIndexes(GrowChildBootstrapEnvelope bootstrap)
        {
            worldStateByKey.Clear();
            worldParameterByKey.Clear();
            ticketById.Clear();
            actionById.Clear();
            unlockedIds.Clear();
            sharedUnlockedIds.Clear();

            foreach (var unlockId in bootstrap.Snapshot.UnlockedIds)
            {
                if (!string.IsNullOrWhiteSpace(unlockId))
                {
                    unlockedIds.Add(unlockId);
                }
            }

            foreach (var unlockId in bootstrap.Snapshot.SharedUnlockedIds)
            {
                if (!string.IsNullOrWhiteSpace(unlockId))
                {
                    sharedUnlockedIds.Add(unlockId);
                }
            }

            foreach (var worldState in bootstrap.Snapshot.WorldStates)
            {
                if (string.IsNullOrWhiteSpace(worldState.WorldId))
                {
                    continue;
                }

                worldStateByKey[BuildOwnerScopedKey(worldState.OwnerScopeType, worldState.OwnerScopeId, worldState.WorldId)] = worldState;
            }

            foreach (var parameter in bootstrap.Snapshot.WorldParameterValues)
            {
                if (string.IsNullOrWhiteSpace(parameter.ParameterKey))
                {
                    continue;
                }

                worldParameterByKey[BuildOwnerScopedKey(parameter.OwnerScopeType, parameter.OwnerScopeId, parameter.ParameterKey)] = parameter;
            }

            foreach (var ticket in bootstrap.Snapshot.TicketCatalog)
            {
                if (!string.IsNullOrWhiteSpace(ticket.Id))
                {
                    ticketById[ticket.Id] = ticket;
                }
            }

            foreach (var action in bootstrap.Snapshot.AvailableActions)
            {
                if (!string.IsNullOrWhiteSpace(action.Id))
                {
                    actionById[action.Id] = action;
                }
            }
        }

        private static string BuildOwnerScopedKey(string ownerScopeType, string ownerScopeId, string key)
        {
            return (ownerScopeType ?? string.Empty) + ":" + (ownerScopeId ?? string.Empty) + ":" + (key ?? string.Empty);
        }
    }
}

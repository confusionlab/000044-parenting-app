using System;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class MiniGameStateStore : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string miniGameId = string.Empty;
        [SerializeField] private string storageNamespace = "mini_game";

        public event Action StateChanged;

        public string MiniGameId => miniGameId;

        private void OnEnable()
        {
            AttachStores();
        }

        private void Start()
        {
            AttachStores();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }
        }

        public void ConfigureMiniGameId(string nextMiniGameId)
        {
            miniGameId = nextMiniGameId ?? string.Empty;
        }

        public JObject GetStateOrEmpty()
        {
            AttachStores();
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(StorageWorldId))
            {
                return new JObject();
            }

            return localWorldStateStore.GetWorldStateOrEmpty(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(
                    localWorldStateStore.CurrentFamilyId,
                    localWorldStateStore.CurrentChildId,
                    ownerScopeIdOverride
                ),
                StorageWorldId
            );
        }

        public bool GetBoolean(string key, bool defaultValue = false)
        {
            var token = GetStateToken(key);
            return token?.Type == JTokenType.Boolean ? token.Value<bool>() : defaultValue;
        }

        public int GetInt(string key, int defaultValue = 0)
        {
            var token = GetStateToken(key);
            return token != null && (token.Type == JTokenType.Integer || token.Type == JTokenType.Float)
                ? token.Value<int>()
                : defaultValue;
        }

        public string GetString(string key, string defaultValue = "")
        {
            var token = GetStateToken(key);
            return token?.Type == JTokenType.String ? token.Value<string>() ?? defaultValue : defaultValue;
        }

        public void SaveState(JObject state)
        {
            AttachStores();
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(StorageWorldId))
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(
                localWorldStateStore.CurrentFamilyId,
                localWorldStateStore.CurrentChildId,
                ownerScopeIdOverride
            );

            localWorldStateStore.SaveWorldState(
                ownerScopeKey,
                ownerScopeId,
                StorageWorldId,
                state != null ? (JObject)state.DeepClone() : new JObject()
            );
            StateChanged?.Invoke();
        }

        public void SetValue(string key, JToken value)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                return;
            }

            var nextState = GetStateOrEmpty();
            nextState[key] = value?.DeepClone() ?? JValue.CreateNull();
            SaveState(nextState);
        }

        public void ClearState()
        {
            SaveState(new JObject());
        }

        private string StorageWorldId => string.IsNullOrWhiteSpace(miniGameId)
            ? string.Empty
            : storageNamespace + ":" + miniGameId.Trim();

        private void AttachStores()
        {
            var nextSnapshotStore = snapshotStore != null
                ? snapshotStore
                : SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();

            if (snapshotStore != null && snapshotStore != nextSnapshotStore)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            snapshotStore = nextSnapshotStore;
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
                snapshotStore.SnapshotChanged += HandleSnapshotChanged;
            }

            var nextLocalStateStore = localWorldStateStore != null
                ? localWorldStateStore
                : LocalWorldStateStore.Instance != null
                    ? LocalWorldStateStore.Instance
                    : FindFirstObjectByType<LocalWorldStateStore>();

            if (nextLocalStateStore == null)
            {
                var localStoreObject = new GameObject("LocalWorldStateStore");
                nextLocalStateStore = localStoreObject.AddComponent<LocalWorldStateStore>();
            }

            if (localWorldStateStore != null && localWorldStateStore != nextLocalStateStore)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }

            localWorldStateStore = nextLocalStateStore;
            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
                localWorldStateStore.StateChanged += HandleLocalStateChanged;
            }
        }

        private JToken GetStateToken(string key)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                return null;
            }

            var state = GetStateOrEmpty();
            return state.TryGetValue(key, out var token) ? token : null;
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            StateChanged?.Invoke();
        }

        private void HandleLocalStateChanged()
        {
            StateChanged?.Invoke();
        }
    }
}

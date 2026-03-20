using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class LocalWorldStateStore : MonoBehaviour
    {
        [Serializable]
        private sealed class PersistedStateDocument
        {
            public Dictionary<string, JObject> WorldStates = new Dictionary<string, JObject>();
        }

        public static LocalWorldStateStore Instance { get; private set; }

        [SerializeField] private SnapshotStore snapshotStore;

        public event Action StateChanged;

        public string CurrentFamilyId => snapshotStore?.FamilyId ?? string.Empty;
        public string CurrentChildId => snapshotStore?.ChildId ?? string.Empty;

        private readonly Dictionary<string, JObject> worldStateByKey = new Dictionary<string, JObject>();
        private readonly HashSet<string> loadedScopeKeys = new HashSet<string>();
        private string currentContextKey = string.Empty;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            gameObject.name = "LocalWorldStateStore";
            DontDestroyOnLoad(gameObject);
        }

        private void OnEnable()
        {
            AttachSnapshotStore();
            ReloadForCurrentContext();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ReloadForCurrentContext();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        private void OnDestroy()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (Instance == this)
            {
                Instance = null;
            }
        }

        public JObject GetWorldStateOrEmpty(string ownerScopeType, string ownerScopeId, string worldId)
        {
            if (string.IsNullOrWhiteSpace(worldId))
            {
                return new JObject();
            }

            EnsureScopeLoaded(ownerScopeType, ownerScopeId);
            return worldStateByKey.TryGetValue(BuildStorageKey(ownerScopeType, ownerScopeId, worldId), out var state)
                ? (JObject)state.DeepClone()
                : new JObject();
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

        public void SaveWorldState(string ownerScopeType, string ownerScopeId, string worldId, JObject state)
        {
            if (string.IsNullOrWhiteSpace(worldId))
            {
                return;
            }

            EnsureScopeLoaded(ownerScopeType, ownerScopeId);
            worldStateByKey[BuildStorageKey(ownerScopeType, ownerScopeId, worldId)] =
                state != null ? (JObject)state.DeepClone() : new JObject();
            PersistScopeDocument(ownerScopeType, ownerScopeId);
            StateChanged?.Invoke();
        }

        public void SetWorldStateValue(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string key,
            JToken value)
        {
            if (string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(key))
            {
                return;
            }

            var nextState = GetWorldStateOrEmpty(ownerScopeType, ownerScopeId, worldId);
            nextState[key] = value?.DeepClone() ?? JValue.CreateNull();
            SaveWorldState(ownerScopeType, ownerScopeId, worldId, nextState);
        }

        private JToken GetWorldStateToken(string ownerScopeType, string ownerScopeId, string worldId, string key)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                return null;
            }

            var state = GetWorldStateOrEmpty(ownerScopeType, ownerScopeId, worldId);
            return state.TryGetValue(key, out var token) ? token : null;
        }

        private void AttachSnapshotStore()
        {
            var nextStore = snapshotStore != null
                ? snapshotStore
                : SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();

            if (nextStore == null)
            {
                return;
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            snapshotStore = nextStore;
            snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            snapshotStore.SnapshotChanged += HandleSnapshotChanged;
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            ReloadForCurrentContext();
        }

        private void ReloadForCurrentContext()
        {
            var nextContextKey = BuildContextKey(CurrentFamilyId, CurrentChildId);
            if (nextContextKey == currentContextKey && loadedScopeKeys.Count > 0)
            {
                return;
            }

            currentContextKey = nextContextKey;
            worldStateByKey.Clear();
            loadedScopeKeys.Clear();

            LoadScopeDocument("family_shared", CurrentFamilyId);
            LoadScopeDocument("child", CurrentChildId);

            StateChanged?.Invoke();
        }

        private static string BuildStorageKey(string ownerScopeType, string ownerScopeId, string worldId)
        {
            return string.Join("::", ownerScopeType ?? string.Empty, ownerScopeId ?? string.Empty, worldId ?? string.Empty);
        }

        private static string BuildContextKey(string familyId, string childId)
        {
            return string.Join("::", familyId ?? string.Empty, childId ?? string.Empty);
        }

        private void LoadScopeDocument(string ownerScopeType, string ownerScopeId)
        {
            var scopeStorageKey = BuildScopeStorageKey(ownerScopeType, ownerScopeId);
            if (!loadedScopeKeys.Add(scopeStorageKey))
            {
                return;
            }

            var storagePath = BuildStoragePath(ownerScopeType, ownerScopeId);
            if (!File.Exists(storagePath))
            {
                return;
            }

            try
            {
                var json = File.ReadAllText(storagePath);
                var document = JsonConvert.DeserializeObject<PersistedStateDocument>(json);
                if (document?.WorldStates == null)
                {
                    return;
                }

                foreach (var entry in document.WorldStates)
                {
                    if (!string.IsNullOrWhiteSpace(entry.Key) && entry.Value != null)
                    {
                        worldStateByKey[entry.Key] = (JObject)entry.Value.DeepClone();
                    }
                }
            }
            catch (Exception error)
            {
                Debug.LogWarning("Failed to load local world state: " + error.Message);
            }
        }

        private void EnsureScopeLoaded(string ownerScopeType, string ownerScopeId)
        {
            var scopeStorageKey = BuildScopeStorageKey(ownerScopeType, ownerScopeId);
            if (loadedScopeKeys.Contains(scopeStorageKey))
            {
                return;
            }

            LoadScopeDocument(ownerScopeType, ownerScopeId);
        }

        private void PersistScopeDocument(string ownerScopeType, string ownerScopeId)
        {
            var storagePath = BuildStoragePath(ownerScopeType, ownerScopeId);

            try
            {
                var directory = Path.GetDirectoryName(storagePath);
                if (!string.IsNullOrWhiteSpace(directory))
                {
                    Directory.CreateDirectory(directory);
                }

                var document = new PersistedStateDocument();
                var entryPrefix = BuildStorageKey(ownerScopeType, ownerScopeId, string.Empty);
                foreach (var entry in worldStateByKey)
                {
                    if (!entry.Key.StartsWith(entryPrefix, StringComparison.Ordinal))
                    {
                        continue;
                    }

                    document.WorldStates[entry.Key] = entry.Value != null
                        ? (JObject)entry.Value.DeepClone()
                        : new JObject();
                }

                File.WriteAllText(
                    storagePath,
                    JsonConvert.SerializeObject(document, Formatting.Indented)
                );
                loadedScopeKeys.Add(BuildScopeStorageKey(ownerScopeType, ownerScopeId));
            }
            catch (Exception error)
            {
                Debug.LogWarning("Failed to persist local world state: " + error.Message);
            }
        }

        private static string BuildScopeStorageKey(string ownerScopeType, string ownerScopeId)
        {
            return string.Join("::", ownerScopeType ?? string.Empty, ownerScopeId ?? string.Empty);
        }

        private static string BuildStoragePath(string ownerScopeType, string ownerScopeId)
        {
            var scopeKey = string.IsNullOrWhiteSpace(ownerScopeType) ? "child" : ownerScopeType;
            var scopeId = string.IsNullOrWhiteSpace(ownerScopeId)
                ? (scopeKey == "family_shared" ? "family_local" : "child_local")
                : SanitizePathSegment(ownerScopeId);

            return Path.Combine(
                Application.persistentDataPath,
                "grow-local-state",
                scopeKey,
                scopeId + ".json"
            );
        }

        private static string SanitizePathSegment(string value)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return string.Empty;
            }

            var sanitized = value;
            var invalidChars = Path.GetInvalidFileNameChars();
            for (var index = 0; index < invalidChars.Length; index += 1)
            {
                sanitized = sanitized.Replace(invalidChars[index], '_');
            }

            return sanitized;
        }
    }
}

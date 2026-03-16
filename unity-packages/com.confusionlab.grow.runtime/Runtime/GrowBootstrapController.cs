using System.IO;
using System;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class GrowBootstrapController : MonoBehaviour
    {
        private const string BridgeDirectoryName = "grow-bridge";
        private const string BootstrapFileName = "unity-bootstrap.json";
        private const float BootstrapPollIntervalSeconds = 1f;

        public static GrowBootstrapController Instance { get; private set; }

        public GrowBootstrapSeed CurrentBootstrap { get; private set; }
        public string LastRuntimeError { get; private set; } = string.Empty;
        public event Action<GrowBootstrapSeed> BootstrapLoaded;
        public event Action<string> RuntimeErrorChanged;

        private string bootstrapFilePath = string.Empty;
        private float nextBootstrapPollTime;
        private long lastBootstrapWriteTicks = -1;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            gameObject.name = "GrowBootstrap";
            DontDestroyOnLoad(gameObject);
            bootstrapFilePath = Path.Combine(
                Application.persistentDataPath,
                BridgeDirectoryName,
                BootstrapFileName
            );
        }

        private void Start()
        {
            LoadBootstrap();
            GrowNativeBridge.EmitReady();
        }

        private void Update()
        {
            if (Time.unscaledTime < nextBootstrapPollTime)
            {
                return;
            }

            nextBootstrapPollTime = Time.unscaledTime + BootstrapPollIntervalSeconds;
            TryReloadBootstrapIfChanged();
        }

        public void LoadBootstrap()
        {
            if (!File.Exists(bootstrapFilePath))
            {
                Debug.LogError("Grow bootstrap file not found at " + bootstrapFilePath);
                return;
            }

            var json = File.ReadAllText(bootstrapFilePath);
            var bootstrapSeed = JsonUtility.FromJson<GrowBootstrapSeed>(json);

            if (bootstrapSeed == null)
            {
                Debug.LogError("Failed to parse Grow bootstrap file.");
                return;
            }

            lastBootstrapWriteTicks = File.GetLastWriteTimeUtc(bootstrapFilePath).Ticks;
            ApplyBootstrapSeed(bootstrapSeed);
        }

        public void RefreshSnapshot()
        {
            GrowNativeBridge.EmitRefreshSnapshot();
            nextBootstrapPollTime = 0f;
        }

        public void RequestTicket(string ticketDefinitionId)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitRequestTicket(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ticketDefinitionId
            );
        }

        public void RequestActionCredit(string actionDefinitionId, string noteText = null)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitRequestActionCredit(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                actionDefinitionId,
                noteText
            );
        }

        public void SaveWorldState(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string contentRevision,
            string stateJson)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitSaveWorldState(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ownerScopeType,
                ownerScopeId,
                worldId,
                contentRevision,
                stateJson
            );
        }

        public void SetWorldParameter(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            string valueJson)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitSetWorldParameter(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ownerScopeType,
                ownerScopeId,
                parameterKey,
                valueJson
            );
        }

        public void ReceiveNativeCommand(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return;
            }

            try
            {
                var command = JsonConvert.DeserializeObject<GrowNativeBridgeCommand>(json);
                if (command == null || string.IsNullOrWhiteSpace(command.Kind))
                {
                    return;
                }

                switch (command.Kind)
                {
                    case "bootstrap":
                        ApplyBootstrapEnvelope(command.Payload?.ToObject<GrowChildBootstrapEnvelope>());
                        return;
                    case "snapshot":
                        ApplySnapshot(command.Payload?.ToObject<GrowChildSnapshot>());
                        return;
                    case "error":
                        var error = command.Payload?.ToObject<GrowNativeErrorPayload>();
                        SetRuntimeError(error?.Message ?? "Unknown native runtime error.");
                        return;
                    default:
                        Debug.LogWarning("Unknown Grow native command kind: " + command.Kind);
                        return;
                }
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to process Grow native command: " + error.Message);
            }
        }

        private bool HasBootstrap()
        {
            if (CurrentBootstrap != null)
            {
                return true;
            }

            Debug.LogWarning("Grow bootstrap is not loaded yet.");
            return false;
        }

        private void TryReloadBootstrapIfChanged(bool force = false)
        {
            if (!File.Exists(bootstrapFilePath))
            {
                return;
            }

            var writeTicks = File.GetLastWriteTimeUtc(bootstrapFilePath).Ticks;
            if (!force && writeTicks == lastBootstrapWriteTicks)
            {
                return;
            }

            LoadBootstrap();
        }

        private void ApplyBootstrapSeed(GrowBootstrapSeed seed)
        {
            if (seed == null)
            {
                return;
            }

            CurrentBootstrap = seed;
            ClearRuntimeError();
            Debug.Log("Loaded Grow bootstrap for child " + CurrentBootstrap.childName);
            BootstrapLoaded?.Invoke(CurrentBootstrap);
        }

        private void ApplyBootstrapEnvelope(GrowChildBootstrapEnvelope bootstrap)
        {
            if (bootstrap == null)
            {
                Debug.LogWarning("Grow native bootstrap command payload was empty.");
                return;
            }

            var rawBootstrapJson = JsonConvert.SerializeObject(bootstrap);
            ApplyBootstrapSeed(new GrowBootstrapSeed
            {
                familyId = bootstrap.LaunchContext?.FamilyId ?? string.Empty,
                childId = bootstrap.LaunchContext?.ChildId ?? string.Empty,
                childName = bootstrap.Snapshot?.Child?.Name ?? string.Empty,
                releaseChannel = bootstrap.LaunchContext?.Channel ?? string.Empty,
                contentVersion = bootstrap.Snapshot?.ContentRelease?.Version ?? string.Empty,
                generatedAt = bootstrap.Snapshot?.GeneratedAt ?? string.Empty,
                rawBootstrapJSON = rawBootstrapJson,
            });
        }

        private void ApplySnapshot(GrowChildSnapshot snapshot)
        {
            if (snapshot == null)
            {
                Debug.LogWarning("Grow native snapshot command payload was empty.");
                return;
            }

            if (CurrentBootstrap == null || string.IsNullOrWhiteSpace(CurrentBootstrap.rawBootstrapJSON))
            {
                Debug.LogWarning("Grow native snapshot arrived before bootstrap. Ignoring snapshot command.");
                return;
            }

            try
            {
                var envelope = JsonConvert.DeserializeObject<GrowChildBootstrapEnvelope>(CurrentBootstrap.rawBootstrapJSON);
                if (envelope == null)
                {
                    Debug.LogWarning("Grow bootstrap envelope was missing while applying snapshot.");
                    return;
                }

                envelope.Snapshot = snapshot;
                ApplyBootstrapEnvelope(envelope);
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to apply Grow snapshot command: " + error.Message);
            }
        }

        private void SetRuntimeError(string message)
        {
            LastRuntimeError = message ?? string.Empty;
            RuntimeErrorChanged?.Invoke(LastRuntimeError);
            if (!string.IsNullOrWhiteSpace(LastRuntimeError))
            {
                Debug.LogWarning("Grow runtime error: " + LastRuntimeError);
            }
        }

        private void ClearRuntimeError()
        {
            if (string.IsNullOrEmpty(LastRuntimeError))
            {
                return;
            }

            LastRuntimeError = string.Empty;
            RuntimeErrorChanged?.Invoke(LastRuntimeError);
        }

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }
        }

        [Serializable]
        private sealed class GrowNativeBridgeCommand
        {
            [JsonProperty("kind")]
            public string Kind { get; set; } = string.Empty;

            [JsonProperty("payload")]
            public JToken Payload { get; set; }
        }

        [Serializable]
        private sealed class GrowNativeErrorPayload
        {
            [JsonProperty("code")]
            public string Code { get; set; } = string.Empty;

            [JsonProperty("message")]
            public string Message { get; set; } = string.Empty;
        }
    }
}

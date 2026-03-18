using System.IO;
using System;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class BootstrapController : MonoBehaviour
    {
        private const string BridgeDirectoryName = "grow-bridge";
        private const string FullBootstrapFileName = "bootstrap.json";
        private const string BootstrapFileName = "unity-bootstrap.json";
        private const float BootstrapPollIntervalSeconds = 1f;

        public static BootstrapController Instance { get; private set; }

        public BootstrapSeed CurrentBootstrap { get; private set; }
        public string LastRuntimeError { get; private set; } = string.Empty;
        public event Action<BootstrapSeed> BootstrapLoaded;
        public event Action<string> RuntimeErrorChanged;
        public event Action<RequestResultPayload> RequestResultReceived;
        public event Action<AiLineResultPayload> AiLineResultReceived;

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
            gameObject.name = "Bootstrap";
            DontDestroyOnLoad(gameObject);
            bootstrapFilePath = Path.Combine(
                Application.persistentDataPath,
                BridgeDirectoryName,
                BootstrapFileName
            );
            NativeCommandReceiver.FlushIfPossible();
        }

        private void Start()
        {
            LoadBootstrap();
            NativeBridge.EmitReady();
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
                var fallbackPath = Path.Combine(
                    Application.persistentDataPath,
                    BridgeDirectoryName,
                    FullBootstrapFileName
                );
                if (TryLoadBootstrapEnvelopeFallback(fallbackPath))
                {
                    return;
                }

                Debug.LogError("Grow bootstrap file not found at " + bootstrapFilePath);
                return;
            }

            var json = File.ReadAllText(bootstrapFilePath);
            var bootstrapSeed = JsonConvert.DeserializeObject<BootstrapSeed>(json);

            if (bootstrapSeed == null)
            {
                Debug.LogError("Failed to parse Grow bootstrap file.");
                return;
            }

            if (string.IsNullOrWhiteSpace(bootstrapSeed.rawBootstrapJSON))
            {
                var fallbackPath = Path.Combine(
                    Application.persistentDataPath,
                    BridgeDirectoryName,
                    FullBootstrapFileName
                );
                if (TryLoadBootstrapEnvelopeFallback(fallbackPath))
                {
                    return;
                }

                Debug.LogError("Grow bootstrap payload was empty.");
                return;
            }

            lastBootstrapWriteTicks = File.GetLastWriteTimeUtc(bootstrapFilePath).Ticks;
            ApplyBootstrapSeed(bootstrapSeed);
        }

        public void RefreshSnapshot()
        {
            NativeBridge.EmitRefreshSnapshot();
            nextBootstrapPollTime = 0f;
        }

        public void OpenMenu()
        {
            NativeBridge.EmitOpenMenu();
        }

        public void RequestTicket(string ticketDefinitionId)
        {
            if (!HasBootstrap())
            {
                return;
            }

            NativeBridge.EmitRequestTicket(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ticketDefinitionId
            );
#if UNITY_EDITOR
            SimulateEditorRequestResult("ticket");
#endif
        }

        public void RequestActionCredit(string actionDefinitionId, string noteText = null)
        {
            if (!HasBootstrap())
            {
                return;
            }

            NativeBridge.EmitRequestActionCredit(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                actionDefinitionId,
                noteText
            );
#if UNITY_EDITOR
            SimulateEditorRequestResult("action");
#endif
        }

        public void ReceiveNativeCommand(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return;
            }

            try
            {
                var command = JsonConvert.DeserializeObject<NativeBridgeCommand>(json);
                if (command == null || string.IsNullOrWhiteSpace(command.Kind))
                {
                    return;
                }

                switch (command.Kind)
                {
                    case "bootstrap":
                        ApplyBootstrapEnvelope(command.Payload?.ToObject<ChildBootstrapEnvelope>());
                        return;
                    case "snapshot":
                        ApplySnapshot(command.Payload?.ToObject<ChildSnapshot>());
                        return;
                    case "error":
                        var error = command.Payload?.ToObject<NativeErrorPayload>();
                        SetRuntimeError(error?.Message ?? "Unknown native runtime error.");
                        return;
                    case "request_result":
                        var requestResult = command.Payload?.ToObject<RequestResultPayload>();
                        if (requestResult != null)
                        {
                            RequestResultReceived?.Invoke(requestResult);
                            if (!requestResult.Success && !string.IsNullOrWhiteSpace(requestResult.Message))
                            {
                                SetRuntimeError(requestResult.Message);
                            }
                        }
                        return;
                    case "ai_line_result":
                        var aiLineResult = command.Payload?.ToObject<AiLineResultPayload>();
                        if (aiLineResult != null)
                        {
                            AiLineResultReceived?.Invoke(aiLineResult);
                            if (!aiLineResult.Success && !string.IsNullOrWhiteSpace(aiLineResult.Error))
                            {
                                Debug.LogWarning("AI line generation failed: " + aiLineResult.Error);
                            }
                        }
                        return;
                    default:
                        Debug.LogWarning("Unknown native command kind: " + command.Kind);
                        return;
                }
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to process native command: " + error.Message);
            }
        }

        private bool HasBootstrap()
        {
            if (CurrentBootstrap != null)
            {
                return true;
            }

            Debug.LogWarning("Bootstrap is not loaded yet.");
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

        private void ApplyBootstrapSeed(BootstrapSeed seed)
        {
            if (seed == null)
            {
                return;
            }

            CurrentBootstrap = seed;
            ClearRuntimeError();
            Debug.Log("Loaded bootstrap for child " + CurrentBootstrap.childName);
            BootstrapLoaded?.Invoke(CurrentBootstrap);
        }

#if UNITY_EDITOR
        private void SimulateEditorRequestResult(string requestKind)
        {
            ClearRuntimeError();
            RequestResultReceived?.Invoke(new RequestResultPayload
            {
                RequestKind = requestKind ?? string.Empty,
                Success = true,
                Message = string.Empty,
            });
        }
#endif

        private bool TryLoadBootstrapEnvelopeFallback(string fallbackPath)
        {
            if (!File.Exists(fallbackPath))
            {
                return false;
            }

            try
            {
                var json = File.ReadAllText(fallbackPath);
                var bootstrap = JsonConvert.DeserializeObject<ChildBootstrapEnvelope>(json);
                if (bootstrap == null)
                {
                    return false;
                }

                lastBootstrapWriteTicks = File.GetLastWriteTimeUtc(fallbackPath).Ticks;
                ApplyBootstrapEnvelope(bootstrap);
                Debug.Log(
                    "Loaded bootstrap via full envelope fallback. " +
                    "Points=" + bootstrap.Snapshot.PointTypes.Count +
                    ", Actions=" + bootstrap.Snapshot.AvailableActions.Count +
                    ", Tickets=" + bootstrap.Snapshot.TicketCatalog.Count +
                    ", Quests=" + bootstrap.Snapshot.ActiveQuests.Count
                );
                return true;
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to load fallback bootstrap envelope: " + error.Message);
                return false;
            }
        }

        private void ApplyBootstrapEnvelope(ChildBootstrapEnvelope bootstrap)
        {
            if (bootstrap == null)
            {
                Debug.LogWarning("Native bootstrap command payload was empty.");
                return;
            }

            var rawBootstrapJson = JsonConvert.SerializeObject(bootstrap);
            ApplyBootstrapSeed(new BootstrapSeed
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

        private void ApplySnapshot(ChildSnapshot snapshot)
        {
            if (snapshot == null)
            {
                Debug.LogWarning("Native snapshot command payload was empty.");
                return;
            }

            if (CurrentBootstrap == null || string.IsNullOrWhiteSpace(CurrentBootstrap.rawBootstrapJSON))
            {
                Debug.LogWarning("Native snapshot arrived before bootstrap. Ignoring snapshot command.");
                return;
            }

            try
            {
                var envelope = JsonConvert.DeserializeObject<ChildBootstrapEnvelope>(CurrentBootstrap.rawBootstrapJSON);
                if (envelope == null)
                {
                    Debug.LogWarning("Bootstrap envelope was missing while applying snapshot.");
                    return;
                }

                envelope.Snapshot = snapshot;
                ApplyBootstrapEnvelope(envelope);
            }
            catch (Exception error)
            {
                Debug.LogError("Failed to apply snapshot command: " + error.Message);
            }
        }

        private void SetRuntimeError(string message)
        {
            LastRuntimeError = message ?? string.Empty;
            RuntimeErrorChanged?.Invoke(LastRuntimeError);
            if (!string.IsNullOrWhiteSpace(LastRuntimeError))
            {
                Debug.LogWarning("Runtime error: " + LastRuntimeError);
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
        private sealed class NativeBridgeCommand
        {
            [JsonProperty("kind")]
            public string Kind { get; set; } = string.Empty;

            [JsonProperty("payload")]
            public JToken Payload { get; set; }
        }

        [Serializable]
        private sealed class NativeErrorPayload
        {
            [JsonProperty("code")]
            public string Code { get; set; } = string.Empty;

            [JsonProperty("message")]
            public string Message { get; set; } = string.Empty;
        }

        [Serializable]
        public sealed class RequestResultPayload
        {
            [JsonProperty("requestKind")]
            public string RequestKind { get; set; } = string.Empty;

            [JsonProperty("success")]
            public bool Success { get; set; }

            [JsonProperty("message")]
            public string Message { get; set; } = string.Empty;
        }

    }
}

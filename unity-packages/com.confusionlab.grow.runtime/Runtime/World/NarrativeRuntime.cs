using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class NarrativeRuntime : MonoBehaviour
    {
        private sealed class ScriptInvocation
        {
            public string Occasion = string.Empty;
            public string PrefabId;
            public string WorldId;
        }

        private sealed class NarrativeContext
        {
            public string Occasion = string.Empty;
            public string WorldId;
            public string PrefabId;
            public string SpeakerName = "Friend";
            public string SpeakerTone = "sunny";
            public Dictionary<string, string> Variables = new Dictionary<string, string>();
            public bool HasDoneActionToday;
            public bool HasAnyPointsToday;
            public bool HasActiveQuests;
            public bool HasRecentUnlock;
            public int ActiveQuestCount;
            public int TotalPointsToday;
            public string LatestActionName;
            public string RecentUnlockName;
            public List<string> RecentActionNames = new List<string>();
            public AiBeatContextPayload AiPayload = new AiBeatContextPayload();
        }

        public static NarrativeRuntime Instance { get; private set; }

        private static readonly Regex TemplatePattern = new Regex(@"\{\{\s*(?<key>[A-Za-z0-9_]+)\s*\}\}", RegexOptions.Compiled);

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private BootstrapController bootstrapController;

        private readonly Queue<ScriptInvocation> pendingInvocations = new Queue<ScriptInvocation>();
        private readonly Dictionary<string, TaskCompletionSource<AiLineResultPayload>> pendingAiRequests =
            new Dictionary<string, TaskCompletionSource<AiLineResultPayload>>();

        private bool isProcessingQueue;
        private bool didFireAppOpen;
        private string lastAppOpenChildId = string.Empty;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void EnsureInstanceExists()
        {
            if (Instance != null)
            {
                return;
            }

            var runtimeObject = new GameObject("NarrativeRuntime");
            DontDestroyOnLoad(runtimeObject);
            runtimeObject.AddComponent<NarrativeRuntime>();
        }

        public static void RunMainCharacterOccasion(string occasion, string worldIdOverride = null)
        {
            Instance?.EnqueueInvocation(new ScriptInvocation
            {
                Occasion = occasion ?? string.Empty,
                WorldId = worldIdOverride,
            });
        }

        public static void RunPrefabInteraction(string prefabId, string worldIdOverride = null)
        {
            if (string.IsNullOrWhiteSpace(prefabId))
            {
                return;
            }

            Instance?.EnqueueInvocation(new ScriptInvocation
            {
                Occasion = "prefab_interaction",
                PrefabId = prefabId.Trim(),
                WorldId = worldIdOverride,
            });
        }

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            DontDestroyOnLoad(gameObject);
        }

        private void OnEnable()
        {
            AttachDependencies();
            Subscribe();
            MaybeQueueAppOpen();
        }

        private void Start()
        {
            AttachDependencies();
            MaybeQueueAppOpen();
        }

        private void OnDisable()
        {
            Unsubscribe();
        }

        private void OnDestroy()
        {
            Unsubscribe();
            if (Instance == this)
            {
                Instance = null;
            }
        }

        private void AttachDependencies()
        {
            if (snapshotStore == null)
            {
                snapshotStore = SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();
            }

            if (bootstrapController == null)
            {
                bootstrapController = BootstrapController.Instance != null
                    ? BootstrapController.Instance
                    : FindFirstObjectByType<BootstrapController>();
            }
        }

        private void Subscribe()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
                snapshotStore.SnapshotChanged += HandleSnapshotChanged;
            }

            if (bootstrapController != null)
            {
                bootstrapController.AiLineResultReceived -= HandleAiLineResultReceived;
                bootstrapController.AiLineResultReceived += HandleAiLineResultReceived;
            }

            SceneManager.sceneLoaded -= HandleSceneLoaded;
            SceneManager.sceneLoaded += HandleSceneLoaded;
        }

        private void Unsubscribe()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (bootstrapController != null)
            {
                bootstrapController.AiLineResultReceived -= HandleAiLineResultReceived;
            }

            SceneManager.sceneLoaded -= HandleSceneLoaded;
        }

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            MaybeQueueAppOpen();
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            MaybeQueueAppOpen();
        }

        private void HandleAiLineResultReceived(AiLineResultPayload payload)
        {
            if (payload == null || string.IsNullOrWhiteSpace(payload.RequestId))
            {
                return;
            }

            if (pendingAiRequests.TryGetValue(payload.RequestId, out var completion))
            {
                completion.TrySetResult(payload);
            }
        }

        private void MaybeQueueAppOpen()
        {
            if (snapshotStore == null || !snapshotStore.IsReady)
            {
                return;
            }

            var childId = snapshotStore.ChildId;
            if (string.IsNullOrWhiteSpace(childId))
            {
                return;
            }

            if (!string.Equals(lastAppOpenChildId, childId, StringComparison.Ordinal))
            {
                didFireAppOpen = false;
                lastAppOpenChildId = childId;
            }

            if (didFireAppOpen)
            {
                return;
            }

            didFireAppOpen = true;
            EnqueueInvocation(new ScriptInvocation
            {
                Occasion = "app_open",
                WorldId = ResolveCurrentWorldId(),
            });
        }

        private void EnqueueInvocation(ScriptInvocation invocation)
        {
            if (invocation == null || string.IsNullOrWhiteSpace(invocation.Occasion))
            {
                return;
            }

            pendingInvocations.Enqueue(invocation);
            if (!isProcessingQueue)
            {
                _ = ProcessQueueAsync();
            }
        }

        private async Task ProcessQueueAsync()
        {
            if (isProcessingQueue)
            {
                return;
            }

            isProcessingQueue = true;
            try
            {
                while (pendingInvocations.Count > 0)
                {
                    var invocation = pendingInvocations.Dequeue();
                    var context = BuildContext(invocation);
                    if (context == null)
                    {
                        continue;
                    }

                    var script = ResolveScript(invocation);
                    if (script == null)
                    {
                        continue;
                    }

                    var lines = await EvaluateScriptAsync(script, context);
                    if (lines.Count == 0)
                    {
                        continue;
                    }

                    var presenter = CharacterDialogPresenter.EnsureInstance();
                    if (presenter == null)
                    {
                        continue;
                    }

                    await presenter.ShowLinesAsync(lines, context.SpeakerName, context.SpeakerTone);
                }
            }
            catch (Exception error)
            {
                Debug.LogError("Narrative runtime failed: " + error.Message);
            }
            finally
            {
                isProcessingQueue = false;
            }
        }

        private AuthoredScriptDefinition ResolveScript(ScriptInvocation invocation)
        {
            if (invocation == null)
            {
                return null;
            }

            if (string.Equals(invocation.Occasion, "prefab_interaction", StringComparison.Ordinal))
            {
                return AuthoredNarrativeScriptCatalog.TryGetPrefabInteractionScript(invocation.PrefabId, out var prefabScript)
                    ? prefabScript
                    : null;
            }

            return AuthoredNarrativeScriptCatalog.TryGetMainCharacterScript(invocation.Occasion, out var mainScript)
                ? mainScript
                : null;
        }

        private NarrativeContext BuildContext(ScriptInvocation invocation)
        {
            if (snapshotStore == null || snapshotStore.CurrentSnapshot == null)
            {
                return null;
            }

            var snapshot = snapshotStore.CurrentSnapshot;
            var context = new NarrativeContext
            {
                Occasion = invocation.Occasion,
                PrefabId = string.IsNullOrWhiteSpace(invocation.PrefabId) ? null : invocation.PrefabId,
                WorldId = string.IsNullOrWhiteSpace(invocation.WorldId) ? ResolveCurrentWorldId() : invocation.WorldId.Trim(),
                ActiveQuestCount = snapshot.ActiveQuests != null ? snapshot.ActiveQuests.Count : 0,
                TotalPointsToday = snapshot.TodayPointsSummary != null ? snapshot.TodayPointsSummary.Total : 0,
            };

            context.HasAnyPointsToday = context.TotalPointsToday > 0;
            context.HasActiveQuests = context.ActiveQuestCount > 0;

            var selectedCharacterId = snapshot.Child?.SelectedCharacterId ?? string.Empty;
            AuthoredCharacterDefinition authoredCharacter = null;
            if (!string.IsNullOrWhiteSpace(selectedCharacterId))
            {
                AuthoredContentCatalog.TryGetCharacter(selectedCharacterId, out authoredCharacter);
            }

            authoredCharacter = authoredCharacter ?? AuthoredContentCatalog.GetFirstCharacterOrNull();

            var characterVariables = new Dictionary<string, string>();
            if (authoredCharacter != null && authoredCharacter.ScriptVariables != null)
            {
                foreach (var pair in authoredCharacter.ScriptVariables)
                {
                    characterVariables[pair.Key] = pair.Value ?? string.Empty;
                }
            }

            var resolvedCharacterName = snapshot.Child != null && !string.IsNullOrWhiteSpace(snapshot.Child.CharacterDisplayName)
                ? snapshot.Child.CharacterDisplayName.Trim()
                : authoredCharacter != null && !string.IsNullOrWhiteSpace(authoredCharacter.Name)
                    ? authoredCharacter.Name.Trim()
                    : string.IsNullOrWhiteSpace(selectedCharacterId)
                        ? "Friend"
                        : selectedCharacterId.Trim();

            characterVariables["characterName"] = resolvedCharacterName;
            context.SpeakerName = resolvedCharacterName;
            context.SpeakerTone = authoredCharacter?.Ui?.SpeechBubbleTone ?? "sunny";

            context.Variables["childName"] = snapshot.Child?.Name ?? "Friend";
            context.Variables["characterName"] = resolvedCharacterName;
            context.Variables["selectedCharacterId"] = selectedCharacterId;
            context.Variables["worldId"] = context.WorldId ?? string.Empty;
            context.Variables["prefabId"] = context.PrefabId ?? string.Empty;

            foreach (var pair in characterVariables)
            {
                context.Variables[pair.Key] = pair.Value ?? string.Empty;
            }

            PopulateRecentActivity(snapshot, context);

            context.Variables["latestActionName"] = context.LatestActionName ?? string.Empty;
            context.Variables["recentUnlockName"] = context.RecentUnlockName ?? string.Empty;
            context.Variables["activeQuestCount"] = context.ActiveQuestCount.ToString();
            context.Variables["pointsBreakdownToday"] = BuildPointsBreakdown(snapshot.TodayPointsSummary);
            context.Variables["totalPointsToday"] = context.TotalPointsToday.ToString();

            context.AiPayload = new AiBeatContextPayload
            {
                Version = "v1",
                FamilyId = snapshotStore.FamilyId,
                ChildId = snapshotStore.ChildId,
                ChildName = snapshot.Child?.Name ?? string.Empty,
                SelectedCharacterId = selectedCharacterId,
                CharacterVariables = characterVariables,
                WorldId = context.WorldId,
                PrefabId = context.PrefabId,
                Occasion = context.Occasion,
                ActiveQuestCount = context.ActiveQuestCount,
                HasAnyPointsToday = context.HasAnyPointsToday,
                TotalPointsToday = context.TotalPointsToday,
                PointsBreakdownToday = context.Variables["pointsBreakdownToday"],
                LatestActionName = context.LatestActionName,
                RecentActionNames = new List<string>(context.RecentActionNames),
                RecentUnlockName = context.RecentUnlockName,
            };

            return context;
        }

        private static void PopulateRecentActivity(ChildSnapshot snapshot, NarrativeContext context)
        {
            if (snapshot?.RecentActivity == null)
            {
                return;
            }

            for (var index = 0; index < snapshot.RecentActivity.Count; index += 1)
            {
                var entry = snapshot.RecentActivity[index];
                if (entry == null)
                {
                    continue;
                }

                if (string.Equals(entry.Kind, "action", StringComparison.OrdinalIgnoreCase))
                {
                    if (!string.IsNullOrWhiteSpace(entry.Title))
                    {
                        context.RecentActionNames.Add(entry.Title.Trim());
                        if (string.IsNullOrWhiteSpace(context.LatestActionName))
                        {
                            context.LatestActionName = entry.Title.Trim();
                        }
                    }
                    continue;
                }

                if (
                    string.IsNullOrWhiteSpace(context.RecentUnlockName) &&
                    string.Equals(entry.Kind, "unlock", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrWhiteSpace(entry.Title)
                )
                {
                    context.RecentUnlockName = entry.Title.Trim();
                }
            }

            if (context.RecentActionNames.Count > 3)
            {
                context.RecentActionNames.RemoveRange(3, context.RecentActionNames.Count - 3);
            }

            context.HasDoneActionToday = !string.IsNullOrWhiteSpace(context.LatestActionName) || context.TotalPointsToday > 0;
            context.HasRecentUnlock = !string.IsNullOrWhiteSpace(context.RecentUnlockName);
        }

        private static string BuildPointsBreakdown(TodayPointsSummarySnapshot summary)
        {
            if (summary?.ByPointType == null || summary.ByPointType.Count == 0)
            {
                return "0 points";
            }

            var parts = new List<string>();
            for (var index = 0; index < summary.ByPointType.Count; index += 1)
            {
                var pointSummary = summary.ByPointType[index];
                if (pointSummary == null)
                {
                    continue;
                }

                parts.Add(pointSummary.Amount + " " + pointSummary.PointTypeName);
            }

            if (parts.Count == 0)
            {
                return "0 points";
            }

            if (parts.Count == 1)
            {
                return parts[0];
            }

            if (parts.Count == 2)
            {
                return parts[0] + " and " + parts[1];
            }

            return string.Join(", ", parts.GetRange(0, parts.Count - 1)) + ", and " + parts[parts.Count - 1];
        }

        private async Task<List<string>> EvaluateScriptAsync(AuthoredScriptDefinition script, NarrativeContext context)
        {
            var lines = new List<string>();
            if (script == null || script.Beats == null || script.Beats.Count == 0)
            {
                return lines;
            }

            var beatsById = new Dictionary<string, JObject>();
            for (var index = 0; index < script.Beats.Count; index += 1)
            {
                var beat = script.Beats[index];
                var beatId = beat?.Value<string>("id");
                if (!string.IsNullOrWhiteSpace(beatId))
                {
                    beatsById[beatId] = beat;
                }
            }

            var currentBeatId = script.EntryBeatId;
            for (var guard = 0; guard < 64 && !string.IsNullOrWhiteSpace(currentBeatId); guard += 1)
            {
                if (!beatsById.TryGetValue(currentBeatId, out var beat) || beat == null)
                {
                    break;
                }

                var beatType = beat.Value<string>("type") ?? string.Empty;
                switch (beatType)
                {
                    case "line":
                        AppendResolvedLine(lines, beat.Value<string>("text"), context);
                        currentBeatId = beat.Value<string>("nextBeatId");
                        break;
                    case "ai_line":
                        var aiLine = await ResolveAiLineAsync(beat, context);
                        if (!string.IsNullOrWhiteSpace(aiLine))
                        {
                            lines.Add(aiLine);
                        }
                        currentBeatId = beat.Value<string>("nextBeatId");
                        break;
                    case "branch":
                        currentBeatId = ResolveBranchNextBeatId(beat, context);
                        break;
                    default:
                        currentBeatId = null;
                        break;
                }
            }

            return lines;
        }

        private static void AppendResolvedLine(List<string> lines, string template, NarrativeContext context)
        {
            var resolved = ResolveTemplate(template, context.Variables);
            if (!string.IsNullOrWhiteSpace(resolved))
            {
                lines.Add(resolved);
            }
        }

        private async Task<string> ResolveAiLineAsync(JObject beat, NarrativeContext context)
        {
            var prompt = ResolveTemplate(beat.Value<string>("prompt"), context.Variables);
            var fallbackText = ResolveTemplate(beat.Value<string>("fallbackText"), context.Variables);
            var skipOnFailure = beat.Value<bool?>("skipOnFailure") ?? false;
            var line = await RequestAiLineAsync(prompt, context.AiPayload);

            if (!string.IsNullOrWhiteSpace(line))
            {
                return line.Trim();
            }

            if (!string.IsNullOrWhiteSpace(fallbackText))
            {
                return fallbackText;
            }

            return skipOnFailure ? null : string.Empty;
        }

        private string ResolveBranchNextBeatId(JObject beat, NarrativeContext context)
        {
            var mode = beat.Value<string>("mode") ?? string.Empty;
            var routes = beat["routes"] as JArray;
            if (routes == null || routes.Count == 0)
            {
                return null;
            }

            if (string.Equals(mode, "random", StringComparison.Ordinal))
            {
                var totalWeight = 0f;
                for (var index = 0; index < routes.Count; index += 1)
                {
                    totalWeight += Mathf.Max(0.01f, routes[index]?.Value<float?>("weight") ?? 1f);
                }

                var roll = UnityEngine.Random.Range(0f, totalWeight);
                var cursor = 0f;
                for (var index = 0; index < routes.Count; index += 1)
                {
                    var route = routes[index];
                    cursor += Mathf.Max(0.01f, route?.Value<float?>("weight") ?? 1f);
                    if (roll <= cursor)
                    {
                        return route?.Value<string>("nextBeatId");
                    }
                }

                return routes[0]?.Value<string>("nextBeatId");
            }

            for (var index = 0; index < routes.Count; index += 1)
            {
                var route = routes[index] as JObject;
                var condition = route?["condition"] as JObject;
                if (EvaluateCondition(condition, context))
                {
                    return route?.Value<string>("nextBeatId");
                }
            }

            return null;
        }

        private static bool EvaluateCondition(JObject condition, NarrativeContext context)
        {
            var conditionType = condition?.Value<string>("type") ?? "always";
            switch (conditionType)
            {
                case "has_done_action_today":
                    return context.HasDoneActionToday;
                case "has_any_points_today":
                    return context.HasAnyPointsToday;
                case "has_active_quests":
                    return context.HasActiveQuests;
                case "prefab_id_is":
                    return string.Equals(
                        condition?.Value<string>("prefabId") ?? string.Empty,
                        context.PrefabId ?? string.Empty,
                        StringComparison.Ordinal
                    );
                case "world_id_is":
                    return string.Equals(
                        condition?.Value<string>("worldId") ?? string.Empty,
                        context.WorldId ?? string.Empty,
                        StringComparison.Ordinal
                    );
                case "has_recent_unlock":
                    return context.HasRecentUnlock;
                case "always":
                default:
                    return true;
            }
        }

        private async Task<string> RequestAiLineAsync(string prompt, AiBeatContextPayload context)
        {
            if (string.IsNullOrWhiteSpace(prompt) || bootstrapController == null || snapshotStore == null)
            {
                return null;
            }

            if (Application.isEditor)
            {
                return null;
            }

            var requestId = Guid.NewGuid().ToString("N");
            var completion = new TaskCompletionSource<AiLineResultPayload>();
            pendingAiRequests[requestId] = completion;
            NativeBridge.EmitGenerateAiBeatLine(requestId, snapshotStore.FamilyId, prompt, context);

            var finishedTask = await Task.WhenAny(completion.Task, Task.Delay(8000));
            pendingAiRequests.Remove(requestId);
            if (finishedTask != completion.Task)
            {
                return null;
            }

            var result = await completion.Task;
            if (result == null || !result.Success)
            {
                return null;
            }

            return string.IsNullOrWhiteSpace(result.Line) ? null : result.Line.Trim();
        }

        private static string ResolveTemplate(string template, Dictionary<string, string> variables)
        {
            if (string.IsNullOrWhiteSpace(template))
            {
                return string.Empty;
            }

            return TemplatePattern.Replace(template, (match) =>
            {
                var key = match.Groups["key"].Value;
                return variables != null && variables.TryGetValue(key, out var value) ? value ?? string.Empty : string.Empty;
            }).Trim();
        }

        private static string ResolveCurrentWorldId()
        {
            var sceneName = SceneManager.GetActiveScene().name;
            switch (sceneName)
            {
                case "ToyBoxDemo":
                    return "home_base";
                default:
                    return "home_base";
            }
        }
    }
}

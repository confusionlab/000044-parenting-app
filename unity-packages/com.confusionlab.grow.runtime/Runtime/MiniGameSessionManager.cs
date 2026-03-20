using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class MiniGameSessionManager : MonoBehaviour
    {
        public sealed class MiniGameSession
        {
            public string MiniGameId { get; set; } = string.Empty;
            public string SceneName { get; set; } = string.Empty;
            public string ReturnSceneName { get; set; } = string.Empty;
            public string LaunchPointId { get; set; } = string.Empty;
            public JObject Payload { get; set; } = new JObject();
        }

        public sealed class MiniGameResult
        {
            public string MiniGameId { get; set; } = string.Empty;
            public bool WasSuccessful { get; set; }
            public string ReturnSceneName { get; set; } = string.Empty;
            public string CompletedAtUtc { get; set; } = string.Empty;
            public JObject Payload { get; set; } = new JObject();
        }

        public static MiniGameSessionManager Instance { get; private set; }

        public MiniGameSession CurrentSession { get; private set; }
        public MiniGameResult LastResult { get; private set; }
        public bool HasActiveSession => CurrentSession != null;

        public event Action<MiniGameSession> SessionStarted;
        public event Action<MiniGameResult> SessionCompleted;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void EnsureInstanceExists()
        {
            EnsureInstance();
        }

        public static MiniGameSessionManager EnsureInstance()
        {
            if (Instance != null)
            {
                return Instance;
            }

            var existing = FindFirstObjectByType<MiniGameSessionManager>();
            if (existing != null)
            {
                Instance = existing;
                return existing;
            }

            var sessionObject = new GameObject("MiniGameSessionManager");
            DontDestroyOnLoad(sessionObject);
            return sessionObject.AddComponent<MiniGameSessionManager>();
        }

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            gameObject.name = "MiniGameSessionManager";
            DontDestroyOnLoad(gameObject);
        }

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }
        }

        public void LaunchMiniGame(
            string miniGameId,
            string sceneName,
            string returnSceneName = null,
            string launchPointId = null,
            JObject payload = null)
        {
            if (string.IsNullOrWhiteSpace(sceneName))
            {
                Debug.LogWarning("MiniGameSessionManager requires a scene name to launch a mini game.");
                return;
            }

            var activeSceneName = SceneManager.GetActiveScene().name;
            var resolvedReturnSceneName = string.IsNullOrWhiteSpace(returnSceneName)
                ? activeSceneName
                : returnSceneName.Trim();

            CurrentSession = new MiniGameSession
            {
                MiniGameId = string.IsNullOrWhiteSpace(miniGameId) ? sceneName.Trim() : miniGameId.Trim(),
                SceneName = sceneName.Trim(),
                ReturnSceneName = resolvedReturnSceneName,
                LaunchPointId = string.IsNullOrWhiteSpace(launchPointId) ? string.Empty : launchPointId.Trim(),
                Payload = payload != null ? (JObject)payload.DeepClone() : new JObject(),
            };
            LastResult = null;

            SessionStarted?.Invoke(CurrentSession);

            if (!string.Equals(activeSceneName, CurrentSession.SceneName, StringComparison.Ordinal))
            {
                SceneManager.LoadScene(CurrentSession.SceneName, LoadSceneMode.Single);
            }
        }

        public void CompleteMiniGame(bool wasSuccessful, JObject payload = null, bool returnToOriginScene = false)
        {
            if (CurrentSession == null)
            {
                return;
            }

            var completedSession = CurrentSession;
            CurrentSession = null;

            LastResult = new MiniGameResult
            {
                MiniGameId = completedSession.MiniGameId,
                WasSuccessful = wasSuccessful,
                ReturnSceneName = completedSession.ReturnSceneName,
                CompletedAtUtc = DateTime.UtcNow.ToString("o"),
                Payload = payload != null ? (JObject)payload.DeepClone() : new JObject(),
            };

            SessionCompleted?.Invoke(LastResult);

            if (returnToOriginScene && !string.IsNullOrWhiteSpace(completedSession.ReturnSceneName))
            {
                SceneManager.LoadScene(completedSession.ReturnSceneName, LoadSceneMode.Single);
            }
        }

        public void ReturnToOriginScene(string fallbackSceneName = null)
        {
            var returnSceneName = CurrentSession != null && !string.IsNullOrWhiteSpace(CurrentSession.ReturnSceneName)
                ? CurrentSession.ReturnSceneName
                : fallbackSceneName;

            CurrentSession = null;

            if (string.IsNullOrWhiteSpace(returnSceneName))
            {
                return;
            }

            if (!string.Equals(SceneManager.GetActiveScene().name, returnSceneName, StringComparison.Ordinal))
            {
                SceneManager.LoadScene(returnSceneName, LoadSceneMode.Single);
            }
        }
    }
}

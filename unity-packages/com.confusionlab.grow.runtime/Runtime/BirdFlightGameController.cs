using System.Collections;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class BirdFlightGameController : MonoBehaviour
    {
        [SerializeField] private MiniGameStateStore stateStore;
        [SerializeField] private BirdFlightPlayer player;
        [SerializeField] private BirdFlightLevelDefinition[] levels = new BirdFlightLevelDefinition[0];
        [SerializeField] private Text levelLabel;
        [SerializeField] private Text hintLabel;
        [SerializeField] private Text statusLabel;
        [SerializeField] private Button resetButton;
        [SerializeField] private float bottomCrashY = -6.5f;
        [SerializeField] private float transitionDelaySeconds = 0.9f;
        [SerializeField] private string unlockedLevelCountKey = "unlockedLevelCount";
        [SerializeField] private string lastPlayedLevelIndexKey = "lastPlayedLevelIndex";

        private int currentLevelIndex;
        private int unlockedLevelCount;
        private bool isTransitioning;
        private Coroutine pendingTransition;

        private void Awake()
        {
            if ((levels == null || levels.Length == 0) && transform.childCount > 0)
            {
                levels = GetComponentsInChildren<BirdFlightLevelDefinition>(true);
            }

            player?.Bind(this);
        }

        private void OnEnable()
        {
            if (resetButton != null)
            {
                resetButton.onClick.RemoveListener(ResetCurrentLevel);
                resetButton.onClick.AddListener(ResetCurrentLevel);
            }
        }

        private void Start()
        {
            player?.Bind(this);
            LoadProgress();
            ShowLevel(currentLevelIndex, false);
        }

        private void Update()
        {
            if (!isTransitioning && player != null && player.CurrentY < bottomCrashY)
            {
                HandleBirdCrash();
            }
        }

        private void OnDisable()
        {
            if (resetButton != null)
            {
                resetButton.onClick.RemoveListener(ResetCurrentLevel);
            }
        }

        public void HandleGoalReached(BirdFlightGoal goal)
        {
            if (isTransitioning || levels == null || levels.Length == 0)
            {
                return;
            }

            var activeGoal = levels[currentLevelIndex] != null ? levels[currentLevelIndex].Goal : null;
            if (goal != null && activeGoal != null && goal != activeGoal)
            {
                return;
            }

            isTransitioning = true;
            player?.StopFlight();

            var nextUnlockedCount = Mathf.Min(levels.Length, currentLevelIndex + 2);
            if (nextUnlockedCount > unlockedLevelCount)
            {
                unlockedLevelCount = nextUnlockedCount;
            }

            SaveProgress(currentLevelIndex);

            var isFinalLevel = currentLevelIndex >= levels.Length - 1;
            if (isFinalLevel)
            {
                if (statusLabel != null)
                {
                    statusLabel.text = "All levels clear.";
                }
                MiniGameSessionManager.EnsureInstance().CompleteMiniGame(
                    true,
                    new JObject
                    {
                        ["miniGameId"] = "bird_flight",
                        ["levelsCleared"] = levels.Length,
                    }
                );
                return;
            }

            if (statusLabel != null)
            {
                statusLabel.text = "Nice flying.";
            }
            QueueTransition(AdvanceToNextLevel);
        }

        public void HandleBirdCrash()
        {
            if (isTransitioning)
            {
                return;
            }

            isTransitioning = true;
            player?.StopFlight();
            if (statusLabel != null)
            {
                statusLabel.text = "Try again.";
            }
            QueueTransition(ResetCurrentLevelImmediate);
        }

        public void ResetCurrentLevel()
        {
            if (pendingTransition != null)
            {
                StopCoroutine(pendingTransition);
                pendingTransition = null;
            }

            isTransitioning = false;
            ResetCurrentLevelImmediate();
        }

        private void QueueTransition(System.Action action)
        {
            if (pendingTransition != null)
            {
                StopCoroutine(pendingTransition);
            }

            pendingTransition = StartCoroutine(RunDelayedTransition(action));
        }

        private IEnumerator RunDelayedTransition(System.Action action)
        {
            yield return new WaitForSeconds(transitionDelaySeconds);
            pendingTransition = null;
            isTransitioning = false;
            action?.Invoke();
        }

        private void AdvanceToNextLevel()
        {
            var nextLevelIndex = Mathf.Min(levels.Length - 1, currentLevelIndex + 1);
            ShowLevel(nextLevelIndex, true);
        }

        private void ResetCurrentLevelImmediate()
        {
            ShowLevel(currentLevelIndex, false);
        }

        private void ShowLevel(int levelIndex, bool markAsCurrent)
        {
            if (levels == null || levels.Length == 0 || player == null)
            {
                return;
            }

            currentLevelIndex = Mathf.Clamp(levelIndex, 0, levels.Length - 1);
            for (var index = 0; index < levels.Length; index += 1)
            {
                if (levels[index] != null)
                {
                    levels[index].gameObject.SetActive(index == currentLevelIndex);
                }
            }

            var level = levels[currentLevelIndex];
            if (level == null)
            {
                return;
            }

            level.Goal?.Bind(this);
            player.ResetForLevel(level.SpawnPosition);

            if (levelLabel != null)
            {
                levelLabel.text = $"Level {currentLevelIndex + 1}/{levels.Length}: {level.DisplayName}";
            }

            if (hintLabel != null)
            {
                hintLabel.text = level.HintText;
            }

            if (statusLabel != null)
            {
                statusLabel.text = "Tap to flap.";
            }

            if (markAsCurrent)
            {
                SaveProgress(currentLevelIndex);
            }
        }

        private void LoadProgress()
        {
            if (stateStore == null)
            {
                unlockedLevelCount = levels != null && levels.Length > 0 ? 1 : 0;
                currentLevelIndex = 0;
                return;
            }

            unlockedLevelCount = Mathf.Clamp(
                stateStore.GetInt(unlockedLevelCountKey, 1),
                1,
                Mathf.Max(1, levels.Length)
            );

            var storedIndex = Mathf.Clamp(
                stateStore.GetInt(lastPlayedLevelIndexKey, 0),
                0,
                Mathf.Max(0, unlockedLevelCount - 1)
            );
            currentLevelIndex = storedIndex;
        }

        private void SaveProgress(int levelIndex)
        {
            if (stateStore == null)
            {
                return;
            }

            stateStore.SetValue(unlockedLevelCountKey, unlockedLevelCount);
            stateStore.SetValue(lastPlayedLevelIndexKey, Mathf.Clamp(levelIndex, 0, Mathf.Max(0, unlockedLevelCount - 1)));
        }
    }
}

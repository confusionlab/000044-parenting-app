using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterDialogPresenter : MonoBehaviour
    {
        public static CharacterDialogPresenter Instance { get; private set; }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void EnsureInstanceExists()
        {
            EnsureInstance();
        }

        public static CharacterDialogPresenter EnsureInstance()
        {
            if (Instance != null)
            {
                return Instance;
            }

            var existing = FindFirstObjectByType<CharacterDialogPresenter>();
            if (existing != null)
            {
                Instance = existing;
                return existing;
            }

            var presenterObject = new GameObject("CharacterDialogPresenter");
            DontDestroyOnLoad(presenterObject);
            return presenterObject.AddComponent<CharacterDialogPresenter>();
        }

        public Task ShowLinesAsync(IReadOnlyList<string> lines, string speakerName, string tone)
        {
            var worldHud = WorldHudController.EnsureInstance();
            if (worldHud == null)
            {
                Debug.LogWarning("CharacterDialogPresenter could not find WorldHudController to show dialog.");
                return Task.CompletedTask;
            }

            return worldHud.ShowDialogAsync(lines, speakerName, tone);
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

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }
        }
    }
}

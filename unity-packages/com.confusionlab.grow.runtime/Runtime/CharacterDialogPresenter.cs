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
            var overlay = KidOverlayUi.Instance != null
                ? KidOverlayUi.Instance
                : FindFirstObjectByType<KidOverlayUi>();

            if (overlay == null)
            {
                Debug.LogWarning("CharacterDialogPresenter could not find KidOverlayUi to show dialog.");
                return Task.CompletedTask;
            }

            return overlay.ShowDialogAsync(lines, speakerName, tone);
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

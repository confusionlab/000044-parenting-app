using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Button))]
    public sealed class MiniGameReturnButton : MonoBehaviour
    {
        [SerializeField] private Button button;
        [SerializeField] private string fallbackSceneName = "Beach";

        private void OnEnable()
        {
            button ??= GetComponent<Button>();
            if (button == null)
            {
                return;
            }

            button.onClick.RemoveListener(HandleClicked);
            button.onClick.AddListener(HandleClicked);
        }

        private void OnDisable()
        {
            if (button != null)
            {
                button.onClick.RemoveListener(HandleClicked);
            }
        }

        public void Configure(string nextFallbackSceneName)
        {
            fallbackSceneName = nextFallbackSceneName ?? string.Empty;
        }

        private void HandleClicked()
        {
            MiniGameSessionManager.EnsureInstance().ReturnToOriginScene(fallbackSceneName);
        }
    }
}

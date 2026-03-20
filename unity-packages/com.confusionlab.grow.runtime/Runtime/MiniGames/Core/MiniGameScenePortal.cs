using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class MiniGameScenePortal : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private string miniGameId = string.Empty;
        [SerializeField] private string targetSceneName = string.Empty;
        [SerializeField] private string returnSceneNameOverride = string.Empty;
        [SerializeField] private string launchPointId = string.Empty;
        [SerializeField] private string launchPayloadJson = string.Empty;

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
        }

        public void Configure(
            string nextMiniGameId,
            string nextTargetSceneName,
            string nextReturnSceneName = null,
            string nextLaunchPointId = null,
            string nextLaunchPayloadJson = null)
        {
            miniGameId = nextMiniGameId ?? string.Empty;
            targetSceneName = nextTargetSceneName ?? string.Empty;
            returnSceneNameOverride = nextReturnSceneName ?? string.Empty;
            launchPointId = nextLaunchPointId ?? string.Empty;
            launchPayloadJson = nextLaunchPayloadJson ?? string.Empty;
        }

        public void OpenMiniGame()
        {
            var payload = ParsePayload(launchPayloadJson);
            MiniGameSessionManager.EnsureInstance().LaunchMiniGame(
                miniGameId,
                targetSceneName,
                returnSceneNameOverride,
                launchPointId,
                payload
            );
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            OpenMiniGame();
        }

        private static JObject ParsePayload(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return new JObject();
            }

            try
            {
                return JObject.Parse(json);
            }
            catch
            {
                Debug.LogWarning("MiniGameScenePortal launch payload was not valid JSON.");
                return new JObject();
            }
        }
    }
}

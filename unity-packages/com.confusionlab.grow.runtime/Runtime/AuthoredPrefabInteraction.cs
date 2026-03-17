using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class AuthoredPrefabInteraction : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private string prefabId = string.Empty;
        [SerializeField] private string worldIdOverride = string.Empty;

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            NarrativeRuntime.RunPrefabInteraction(
                prefabId,
                string.IsNullOrWhiteSpace(worldIdOverride) ? null : worldIdOverride.Trim()
            );
        }
    }
}

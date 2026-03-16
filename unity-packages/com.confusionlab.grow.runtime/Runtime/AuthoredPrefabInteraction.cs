using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class AuthoredPrefabInteraction : MonoBehaviour
    {
        [SerializeField] private string prefabId = string.Empty;
        [SerializeField] private string worldIdOverride = string.Empty;

        private void OnMouseUpAsButton()
        {
            if (!isActiveAndEnabled || UiInputGuard.IsPointerOverUi())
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

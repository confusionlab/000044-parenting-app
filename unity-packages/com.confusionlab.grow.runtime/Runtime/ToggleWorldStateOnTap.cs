using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class ToggleWorldStateOnTap : MonoBehaviour
    {
        [SerializeField] private WorldStateBool stateSource;

        private void OnMouseUpAsButton()
        {
            if (UiInputGuard.IsPointerOverUi())
            {
                return;
            }

            if (stateSource != null)
            {
                stateSource.Toggle();
            }
        }
    }
}

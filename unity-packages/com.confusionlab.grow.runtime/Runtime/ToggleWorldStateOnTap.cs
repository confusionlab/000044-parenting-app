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
            if (stateSource != null)
            {
                stateSource.Toggle();
            }
        }
    }
}

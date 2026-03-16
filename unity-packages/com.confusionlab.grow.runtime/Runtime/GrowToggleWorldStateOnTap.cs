using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class GrowToggleWorldStateOnTap : MonoBehaviour
    {
        [SerializeField] private GrowWorldStateBool stateSource;

        private void OnMouseUpAsButton()
        {
            if (stateSource != null)
            {
                stateSource.Toggle();
            }
        }
    }
}

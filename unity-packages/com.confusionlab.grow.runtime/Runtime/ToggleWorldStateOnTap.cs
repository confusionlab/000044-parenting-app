using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class ToggleWorldStateOnTap : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private WorldStateBool stateSource;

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

            if (stateSource != null)
            {
                stateSource.Toggle();
            }
        }
    }
}

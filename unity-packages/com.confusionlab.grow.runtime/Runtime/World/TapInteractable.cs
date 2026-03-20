using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class TapInteractable : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private UnityEvent onTapped = new UnityEvent();

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
        }

        public void TriggerTap()
        {
            onTapped?.Invoke();
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            onTapped?.Invoke();
        }
    }
}

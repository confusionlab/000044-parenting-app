using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class TapInteractable : MonoBehaviour
    {
        [SerializeField] private UnityEvent onTapped = new UnityEvent();

        public void TriggerTap()
        {
            onTapped?.Invoke();
        }

        private void OnMouseUpAsButton()
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            if (UiInputGuard.IsPointerOverUi())
            {
                return;
            }

            onTapped?.Invoke();
        }
    }
}

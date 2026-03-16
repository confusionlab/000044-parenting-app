using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowTapInteractable : MonoBehaviour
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

            onTapped?.Invoke();
        }
    }
}

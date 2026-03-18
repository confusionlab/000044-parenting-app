using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class WorldHudInteractive : MonoBehaviour, IPointerClickHandler
    {
        private WorldHudController owner;
        private string actionId = string.Empty;

        public void Initialize(WorldHudController nextOwner, string nextActionId)
        {
            owner = nextOwner;
            actionId = nextActionId ?? string.Empty;
        }

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled || owner == null || string.IsNullOrWhiteSpace(actionId))
            {
                return;
            }

            owner.HandleHudAction(actionId);
        }
    }
}

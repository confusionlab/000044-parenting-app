using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WorldHudInteractive : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private string defaultActionId = string.Empty;

        private WorldHudController owner;
        private string actionId = string.Empty;

        public void Initialize(WorldHudController nextOwner, string nextActionId)
        {
            owner = nextOwner;
            actionId = string.IsNullOrWhiteSpace(nextActionId)
                ? defaultActionId ?? string.Empty
                : nextActionId;
        }

        public void Bind(WorldHudController nextOwner)
        {
            owner = nextOwner;
            actionId = defaultActionId ?? string.Empty;
        }

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            if (GetComponentInParent<Canvas>() == null)
            {
                InputSystemSupport.WarnIfMissingRaycastCollider(this);
            }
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

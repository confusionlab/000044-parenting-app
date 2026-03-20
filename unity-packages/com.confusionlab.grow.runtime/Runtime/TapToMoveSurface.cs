using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class TapToMoveSurface : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private Camera worldCamera;
        [SerializeField] private CharacterMover2D characterMover;

        private Camera ActiveCamera => ResolveCamera();

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady(ActiveCamera);
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            var mover = characterMover != null
                ? characterMover
                : CharacterMover2D.Instance != null
                    ? CharacterMover2D.Instance
                    : FindFirstObjectByType<CharacterMover2D>();
            var cameraToUse = ActiveCamera;
            if (mover == null || cameraToUse == null)
            {
                return;
            }

            var distanceFromCamera = Mathf.Abs(mover.GroundPosition.z - cameraToUse.transform.position.z);
            var pointer = new Vector3(eventData.position.x, eventData.position.y, 0f);
            pointer.z = distanceFromCamera;
            var worldPoint = cameraToUse.ScreenToWorldPoint(pointer);
            mover.ShowTapIndicator(worldPoint);
            mover.MoveTo(worldPoint);
        }

        private Camera ResolveCamera()
        {
            if (worldCamera != null)
            {
                return worldCamera;
            }

            if (Camera.main != null)
            {
                return Camera.main;
            }

            return FindFirstObjectByType<Camera>();
        }
    }
}

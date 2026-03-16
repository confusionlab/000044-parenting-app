using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class TapToMoveSurface : MonoBehaviour
    {
        [SerializeField] private Camera worldCamera;
        [SerializeField] private CharacterMover2D characterMover;

        private Camera ActiveCamera => ResolveCamera();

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
            var pointer = Input.mousePosition;
            pointer.z = distanceFromCamera;
            var worldPoint = cameraToUse.ScreenToWorldPoint(pointer);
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

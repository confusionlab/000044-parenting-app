using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CameraFollow2D : MonoBehaviour
    {
        [SerializeField] private Camera worldCamera;
        [SerializeField] private CharacterMover2D characterMover;
        [SerializeField] private Vector2 deadZoneSize = new Vector2(2.8f, 1.8f);
        [SerializeField] private float smoothTime = 0.22f;
        [SerializeField] private float maxSpeed = 30f;
        [SerializeField] private bool clampX = true;
        [SerializeField] private Vector2 xRange = new Vector2(-3f, 3f);
        [SerializeField] private bool clampY = true;
        [SerializeField] private Vector2 yRange = new Vector2(-1.5f, 1.5f);
        [SerializeField] private bool snapOnAcquire = true;

        private Vector3 followVelocity = Vector3.zero;
        private CharacterMover2D resolvedMover;
        private bool hasTargetLock;

        private void OnEnable()
        {
            followVelocity = Vector3.zero;
            hasTargetLock = false;
        }

        private void LateUpdate()
        {
            var cameraToUse = ResolveCamera();
            var mover = ResolveCharacterMover();
            if (cameraToUse == null || mover == null)
            {
                return;
            }

            var targetPosition = mover.GroundPosition;
            var desiredPosition = ResolveDesiredCameraPosition(cameraToUse.transform.position, targetPosition);
            desiredPosition.z = cameraToUse.transform.position.z;

            var targetChanged = resolvedMover != mover;
            resolvedMover = mover;

            if (!hasTargetLock || targetChanged)
            {
                followVelocity = Vector3.zero;
                hasTargetLock = true;

                if (snapOnAcquire)
                {
                    cameraToUse.transform.position = desiredPosition;
                    return;
                }
            }

            var nextPosition = Vector3.SmoothDamp(
                cameraToUse.transform.position,
                desiredPosition,
                ref followVelocity,
                Mathf.Max(0.01f, smoothTime),
                Mathf.Max(0.01f, maxSpeed),
                Time.unscaledDeltaTime
            );

            cameraToUse.transform.position = nextPosition;
        }

        private Camera ResolveCamera()
        {
            if (worldCamera != null)
            {
                return worldCamera;
            }

            if (TryGetComponent<Camera>(out var attachedCamera))
            {
                worldCamera = attachedCamera;
                return worldCamera;
            }

            if (Camera.main != null)
            {
                worldCamera = Camera.main;
                return worldCamera;
            }

            worldCamera = FindFirstObjectByType<Camera>();
            return worldCamera;
        }

        private CharacterMover2D ResolveCharacterMover()
        {
            if (characterMover != null)
            {
                return characterMover;
            }

            if (CharacterMover2D.Instance != null)
            {
                return CharacterMover2D.Instance;
            }

            return FindFirstObjectByType<CharacterMover2D>();
        }

        private Vector3 ResolveDesiredCameraPosition(Vector3 currentCameraPosition, Vector3 targetPosition)
        {
            var desired = currentCameraPosition;
            var halfDeadZoneWidth = Mathf.Max(0f, deadZoneSize.x * 0.5f);
            var halfDeadZoneHeight = Mathf.Max(0f, deadZoneSize.y * 0.5f);

            var deltaX = targetPosition.x - currentCameraPosition.x;
            if (Mathf.Abs(deltaX) > halfDeadZoneWidth)
            {
                desired.x = targetPosition.x - Mathf.Sign(deltaX) * halfDeadZoneWidth;
            }

            var deltaY = targetPosition.y - currentCameraPosition.y;
            if (Mathf.Abs(deltaY) > halfDeadZoneHeight)
            {
                desired.y = targetPosition.y - Mathf.Sign(deltaY) * halfDeadZoneHeight;
            }

            if (clampX)
            {
                desired.x = Mathf.Clamp(desired.x, xRange.x, xRange.y);
            }

            if (clampY)
            {
                desired.y = Mathf.Clamp(desired.y, yRange.x, yRange.y);
            }

            return desired;
        }
    }
}

using System;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class Draggable2D : MonoBehaviour, IBeginDragHandler, IDragHandler, IEndDragHandler
    {
        [Serializable]
        public sealed class Vector2Event : UnityEvent<Vector2> { }

        [SerializeField] private Camera worldCamera;
        [SerializeField] private bool useLocalPosition;
        [SerializeField] private bool clampX;
        [SerializeField] private Vector2 xRange = new Vector2(-10f, 10f);
        [SerializeField] private bool clampY;
        [SerializeField] private Vector2 yRange = new Vector2(-10f, 10f);
        [SerializeField] private UnityEvent onDragStarted = new UnityEvent();
        [SerializeField] private Vector2Event onDragged = new Vector2Event();
        [SerializeField] private UnityEvent onDragEnded = new UnityEvent();

        public bool IsDragging { get; private set; }

        private Vector3 dragOffset;
        private float screenDepth;

        private Camera ActiveCamera => ResolveCamera();

        private void OnDisable()
        {
            IsDragging = false;
        }

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady(ActiveCamera);
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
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

            return UnityEngine.Object.FindFirstObjectByType<Camera>();
        }

        public void OnBeginDrag(PointerEventData eventData)
        {
            var cameraToUse = ActiveCamera;
            if (cameraToUse == null)
            {
                Debug.LogWarning("Draggable2D requires a camera.");
                return;
            }

            var currentWorldPosition = useLocalPosition && transform.parent != null
                ? transform.parent.TransformPoint(transform.localPosition)
                : transform.position;

            screenDepth = cameraToUse.WorldToScreenPoint(currentWorldPosition).z;
            var pointerWorldPosition = PointerToWorldPosition(eventData, cameraToUse, screenDepth);
            dragOffset = currentWorldPosition - pointerWorldPosition;
            IsDragging = true;
            onDragStarted?.Invoke();
        }

        public void OnDrag(PointerEventData eventData)
        {
            if (!IsDragging)
            {
                return;
            }

            var cameraToUse = ActiveCamera;
            if (cameraToUse == null)
            {
                return;
            }

            var pointerWorldPosition = PointerToWorldPosition(eventData, cameraToUse, screenDepth);
            var nextWorldPosition = pointerWorldPosition + dragOffset;
            ApplyPosition(nextWorldPosition);
        }

        public void OnEndDrag(PointerEventData eventData)
        {
            if (!IsDragging)
            {
                return;
            }

            IsDragging = false;
            onDragEnded?.Invoke();
        }

        private void ApplyPosition(Vector3 nextWorldPosition)
        {
            if (useLocalPosition && transform.parent != null)
            {
                var nextLocalPosition = transform.parent.InverseTransformPoint(nextWorldPosition);
                nextLocalPosition.x = clampX ? Mathf.Clamp(nextLocalPosition.x, xRange.x, xRange.y) : nextLocalPosition.x;
                nextLocalPosition.y = clampY ? Mathf.Clamp(nextLocalPosition.y, yRange.x, yRange.y) : nextLocalPosition.y;
                nextLocalPosition.z = transform.localPosition.z;
                transform.localPosition = nextLocalPosition;
                onDragged?.Invoke(new Vector2(nextLocalPosition.x, nextLocalPosition.y));
                return;
            }

            nextWorldPosition.x = clampX ? Mathf.Clamp(nextWorldPosition.x, xRange.x, xRange.y) : nextWorldPosition.x;
            nextWorldPosition.y = clampY ? Mathf.Clamp(nextWorldPosition.y, yRange.x, yRange.y) : nextWorldPosition.y;
            nextWorldPosition.z = transform.position.z;
            transform.position = nextWorldPosition;
            onDragged?.Invoke(new Vector2(nextWorldPosition.x, nextWorldPosition.y));
        }

        private static Vector3 PointerToWorldPosition(PointerEventData eventData, Camera cameraToUse, float depth)
        {
            var pointerPosition = new Vector3(eventData.position.x, eventData.position.y, depth);
            pointerPosition.z = depth;
            return cameraToUse.ScreenToWorldPoint(pointerPosition);
        }
    }
}

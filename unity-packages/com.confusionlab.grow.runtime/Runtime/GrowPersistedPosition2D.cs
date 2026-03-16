using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowPersistedPosition2D : MonoBehaviour
    {
        [Serializable]
        public sealed class Vector3Event : UnityEvent<Vector3> { }

        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private GrowOwnerScopeType ownerScopeType = GrowOwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = string.Empty;
        [SerializeField] private string contentRevision = "v1";
        [SerializeField] private string stateKey = "position";
        [SerializeField] private bool useLocalPosition;
        [SerializeField] private bool saveOnDisable;
        [SerializeField] private GrowDraggable2D draggable;
        [SerializeField] private Vector3Event onLoaded = new Vector3Event();

        private void OnEnable()
        {
            AttachSnapshotStore();
            ApplySavedPosition();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ApplySavedPosition();
        }

        private void OnDisable()
        {
            if (saveOnDisable)
            {
                SaveCurrentPosition();
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        public void ApplySavedPosition()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            if (draggable == null)
            {
                draggable = GetComponent<GrowDraggable2D>();
            }

            if (draggable != null && draggable.IsDragging)
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride);
            var state = snapshotStore.GetWorldStateOrEmpty(ownerScopeKey, ownerScopeId, worldId);
            if (!state.TryGetValue(stateKey, out var valueToken) || valueToken is not JObject positionObject)
            {
                return;
            }

            var nextPosition = new Vector3(
                ReadFloat(positionObject, "x", useLocalPosition ? transform.localPosition.x : transform.position.x),
                ReadFloat(positionObject, "y", useLocalPosition ? transform.localPosition.y : transform.position.y),
                ReadFloat(positionObject, "z", useLocalPosition ? transform.localPosition.z : transform.position.z)
            );

            if (useLocalPosition)
            {
                transform.localPosition = nextPosition;
            }
            else
            {
                transform.position = nextPosition;
            }

            onLoaded?.Invoke(nextPosition);
        }

        public void SaveCurrentPosition()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var currentPosition = useLocalPosition ? transform.localPosition : transform.position;
            var payload = new JObject
            {
                ["x"] = currentPosition.x,
                ["y"] = currentPosition.y,
                ["z"] = currentPosition.z,
            };

            snapshotStore.SetWorldStateValue(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
                worldId,
                contentRevision,
                stateKey,
                payload
            );
        }

        private void AttachSnapshotStore()
        {
            var nextStore = snapshotStore != null
                ? snapshotStore
                : GrowSnapshotStore.Instance != null
                    ? GrowSnapshotStore.Instance
                    : FindFirstObjectByType<GrowSnapshotStore>();

            if (nextStore == null)
            {
                return;
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            snapshotStore = nextStore;
            snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            snapshotStore.SnapshotChanged += HandleSnapshotChanged;
        }

        private void HandleSnapshotChanged(GrowChildBootstrapEnvelope bootstrap)
        {
            ApplySavedPosition();
        }

        private static float ReadFloat(JObject source, string key, float fallback)
        {
            var value = source[key];
            if (value == null || value.Type == JTokenType.Null)
            {
                return fallback;
            }

            return value.Value<float>();
        }
    }
}

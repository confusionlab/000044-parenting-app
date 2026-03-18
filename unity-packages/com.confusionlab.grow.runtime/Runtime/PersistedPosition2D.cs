using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class PersistedPosition2D : MonoBehaviour
    {
        [Serializable]
        public sealed class Vector3Event : UnityEvent<Vector3> { }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = string.Empty;
        [SerializeField] private string stateKey = "position";
        [SerializeField] private bool useLocalPosition;
        [SerializeField] private bool saveOnDisable;
        [SerializeField] private Draggable2D draggable;
        [SerializeField] private Vector3Event onLoaded = new Vector3Event();

        private void OnEnable()
        {
            AttachStores();
            ApplySavedPosition();
        }

        private void Start()
        {
            AttachStores();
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

            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }
        }

        public void ApplySavedPosition()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            if (draggable == null)
            {
                draggable = GetComponent<Draggable2D>();
            }

            if (draggable != null && draggable.IsDragging)
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(
                localWorldStateStore.CurrentFamilyId,
                localWorldStateStore.CurrentChildId,
                ownerScopeIdOverride
            );
            var state = localWorldStateStore.GetWorldStateOrEmpty(ownerScopeKey, ownerScopeId, worldId);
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
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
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

            localWorldStateStore.SetWorldStateValue(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(
                    localWorldStateStore.CurrentFamilyId,
                    localWorldStateStore.CurrentChildId,
                    ownerScopeIdOverride
                ),
                worldId,
                stateKey,
                payload
            );
        }

        public void ConfigureStateTarget(string nextWorldId, string nextStateKey = null)
        {
            if (!string.IsNullOrWhiteSpace(nextWorldId))
            {
                worldId = nextWorldId.Trim();
            }

            if (!string.IsNullOrWhiteSpace(nextStateKey))
            {
                stateKey = nextStateKey.Trim();
            }
        }

        private void AttachStores()
        {
            var nextStore = snapshotStore != null
                ? snapshotStore
                : SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();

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

            var nextLocalStore = localWorldStateStore != null
                ? localWorldStateStore
                : LocalWorldStateStore.Instance != null
                    ? LocalWorldStateStore.Instance
                    : FindFirstObjectByType<LocalWorldStateStore>();

            if (nextLocalStore == null)
            {
                return;
            }

            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }

            localWorldStateStore = nextLocalStore;
            localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            localWorldStateStore.StateChanged += HandleLocalStateChanged;
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            ApplySavedPosition();
        }

        private void HandleLocalStateChanged()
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

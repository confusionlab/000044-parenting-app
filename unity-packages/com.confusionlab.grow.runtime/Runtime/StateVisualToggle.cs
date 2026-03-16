using System.Collections.Generic;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class StateVisualToggle : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
        [SerializeField] private string stateKey = "appleDelivered";
        [SerializeField] private bool defaultValue;
        [SerializeField] private bool invert;
        [SerializeField] private List<GameObject> whenTrue = new List<GameObject>();
        [SerializeField] private List<GameObject> whenFalse = new List<GameObject>();

        private void OnEnable()
        {
            AttachSnapshotStore();
            ApplyVisualState();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ApplyVisualState();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }
        }

        private void AttachSnapshotStore()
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
            ApplyVisualState();
        }

        private void HandleLocalStateChanged()
        {
            ApplyVisualState();
        }

        private void ApplyVisualState()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var isTrue = localWorldStateStore.GetWorldStateBoolean(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(
                    localWorldStateStore.CurrentFamilyId,
                    localWorldStateStore.CurrentChildId,
                    ownerScopeIdOverride
                ),
                worldId,
                stateKey,
                defaultValue
            );

            if (invert)
            {
                isTrue = !isTrue;
            }

            SetTargets(whenTrue, isTrue);
            SetTargets(whenFalse, !isTrue);
        }

        private static void SetTargets(List<GameObject> targets, bool isActive)
        {
            for (var index = 0; index < targets.Count; index += 1)
            {
                var target = targets[index];
                if (target != null)
                {
                    target.SetActive(isActive);
                }
            }
        }
    }
}

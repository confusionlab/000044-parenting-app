using System.Collections.Generic;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowStateVisualToggle : MonoBehaviour
    {
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private GrowOwnerScopeType ownerScopeType = GrowOwnerScopeType.Child;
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
            ApplyVisualState();
        }

        private void ApplyVisualState()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var isTrue = snapshotStore.GetWorldStateBoolean(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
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

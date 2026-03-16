using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowUnlockGate : MonoBehaviour
    {
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private string unlockId = string.Empty;
        [SerializeField] private bool includeSharedUnlocks = true;
        [SerializeField] private bool invert;
        [SerializeField] private List<GameObject> targets = new List<GameObject>();
        [SerializeField] private UnityEvent onUnlocked = new UnityEvent();
        [SerializeField] private UnityEvent onLocked = new UnityEvent();

        private bool? lastAppliedState;

        private void OnEnable()
        {
            AttachSnapshotStore();
            ApplyGateState();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ApplyGateState();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        public void RefreshState()
        {
            ApplyGateState();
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
            ApplyGateState();
        }

        private void ApplyGateState()
        {
            var isUnlocked =
                string.IsNullOrWhiteSpace(unlockId) ||
                (snapshotStore != null && snapshotStore.HasUnlock(unlockId, includeSharedUnlocks));
            var isVisible = invert ? !isUnlocked : isUnlocked;

            for (var index = 0; index < targets.Count; index += 1)
            {
                var target = targets[index];
                if (target != null)
                {
                    target.SetActive(isVisible);
                }
            }

            if (lastAppliedState == isVisible)
            {
                return;
            }

            lastAppliedState = isVisible;
            if (isVisible)
            {
                onUnlocked?.Invoke();
            }
            else
            {
                onLocked?.Invoke();
            }
        }
    }
}

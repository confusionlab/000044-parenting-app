using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WorldStateBool : MonoBehaviour
    {
        [Serializable]
        public sealed class BoolEvent : UnityEvent<bool> { }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = string.Empty;
        [SerializeField] private string contentRevision = "v1";
        [SerializeField] private string stateKey = string.Empty;
        [SerializeField] private bool defaultValue;
        [SerializeField] private BoolEvent onValueChanged = new BoolEvent();

        public bool CurrentValue { get; private set; }

        private bool hasAppliedValue;

        private void OnEnable()
        {
            AttachSnapshotStore();
            ApplyFromSnapshot();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ApplyFromSnapshot();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        public void SetValue(bool nextValue)
        {
            CurrentValue = nextValue;
            hasAppliedValue = true;
            onValueChanged?.Invoke(nextValue);

            if (snapshotStore == null)
            {
                return;
            }

            snapshotStore.SetWorldStateValue(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
                worldId,
                contentRevision,
                stateKey,
                new JValue(nextValue)
            );
        }

        public void SetTrue()
        {
            SetValue(true);
        }

        public void SetFalse()
        {
            SetValue(false);
        }

        public void Toggle()
        {
            SetValue(!CurrentValue);
        }

        public void ApplyFromSnapshot()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var nextValue = snapshotStore.GetWorldStateBoolean(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
                worldId,
                stateKey,
                defaultValue
            );

            if (hasAppliedValue && CurrentValue == nextValue)
            {
                return;
            }

            CurrentValue = nextValue;
            hasAppliedValue = true;
            onValueChanged?.Invoke(nextValue);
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
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            ApplyFromSnapshot();
        }
    }
}

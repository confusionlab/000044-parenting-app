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
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = string.Empty;
        [SerializeField] private string stateKey = string.Empty;
        [SerializeField] private bool defaultValue;
        [SerializeField] private BoolEvent onValueChanged = new BoolEvent();

        public bool CurrentValue { get; private set; }

        private bool hasAppliedValue;

        private void OnEnable()
        {
            AttachStores();
            ApplyFromLocalState();
        }

        private void Start()
        {
            AttachStores();
            ApplyFromLocalState();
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

        public void SetValue(bool nextValue)
        {
            CurrentValue = nextValue;
            hasAppliedValue = true;
            onValueChanged?.Invoke(nextValue);

            if (localWorldStateStore == null)
            {
                return;
            }

            localWorldStateStore.SetWorldStateValue(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(
                    localWorldStateStore.CurrentFamilyId,
                    localWorldStateStore.CurrentChildId,
                    ownerScopeIdOverride
                ),
                worldId,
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

        public void ApplyFromLocalState()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var nextValue = localWorldStateStore.GetWorldStateBoolean(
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

            if (hasAppliedValue && CurrentValue == nextValue)
            {
                return;
            }

            CurrentValue = nextValue;
            hasAppliedValue = true;
            onValueChanged?.Invoke(nextValue);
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
            ApplyFromLocalState();
        }

        private void HandleLocalStateChanged()
        {
            ApplyFromLocalState();
        }
    }
}

using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CollectibleItem : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private InventoryStore inventoryStore;
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private string itemId = "apple";
        [SerializeField] private int quantity = 1;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
        [SerializeField] private string collectedStateKey = "collectible.apple_1";
        [SerializeField] private List<GameObject> targets = new List<GameObject>();
        [SerializeField] private UnityEvent onCollected = new UnityEvent();

        private bool isCollected;

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
            AttachStores();
            ApplyPersistedState();
        }

        private void Start()
        {
            AttachStores();
            ApplyPersistedState();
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

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            Collect();
        }

        public void Collect()
        {
            if (isCollected || inventoryStore == null)
            {
                return;
            }

            if (!inventoryStore.AddItem(itemId, quantity))
            {
                return;
            }

            isCollected = true;
            PersistCollectedState();
            SetTargetsActive(false);
            onCollected?.Invoke();
        }

        private void AttachStores()
        {
            if (inventoryStore == null)
            {
                inventoryStore = InventoryStore.Instance != null
                    ? InventoryStore.Instance
                    : FindFirstObjectByType<InventoryStore>();
            }

            var nextSnapshotStore = snapshotStore != null
                ? snapshotStore
                : SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();

            if (nextSnapshotStore == null)
            {
                return;
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            snapshotStore = nextSnapshotStore;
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
            ApplyPersistedState();
        }

        private void HandleLocalStateChanged()
        {
            ApplyPersistedState();
        }

        private void ApplyPersistedState()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(collectedStateKey))
            {
                return;
            }

            isCollected = localWorldStateStore.GetWorldStateBoolean(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(
                    localWorldStateStore.CurrentFamilyId,
                    localWorldStateStore.CurrentChildId,
                    ownerScopeIdOverride
                ),
                worldId,
                collectedStateKey,
                false
            );

            SetTargetsActive(!isCollected);
        }

        private void PersistCollectedState()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(collectedStateKey))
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
                collectedStateKey,
                new JValue(true)
            );
        }

        private void SetTargetsActive(bool isActive)
        {
            var colliders = GetComponentsInChildren<Collider>(true);
            for (var index = 0; index < colliders.Length; index += 1)
            {
                colliders[index].enabled = isActive;
            }

            if (targets.Count == 0)
            {
                var renderers = GetComponentsInChildren<Renderer>(true);
                for (var index = 0; index < renderers.Length; index += 1)
                {
                    if (renderers[index] != null)
                    {
                        renderers[index].enabled = isActive;
                    }
                }
                return;
            }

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

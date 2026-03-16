using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowCollectibleItem : MonoBehaviour
    {
        [SerializeField] private GrowInventoryStore inventoryStore;
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private string itemId = "apple";
        [SerializeField] private int quantity = 1;
        [SerializeField] private GrowOwnerScopeType ownerScopeType = GrowOwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
        [SerializeField] private string contentRevision = "toy_box_demo_v1";
        [SerializeField] private string collectedStateKey = "collectible.apple_1";
        [SerializeField] private List<GameObject> targets = new List<GameObject>();
        [SerializeField] private UnityEvent onCollected = new UnityEvent();

        private bool isCollected;

        private void OnEnable()
        {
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
        }

        private void OnMouseUpAsButton()
        {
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
                inventoryStore = GrowInventoryStore.Instance != null
                    ? GrowInventoryStore.Instance
                    : FindFirstObjectByType<GrowInventoryStore>();
            }

            var nextSnapshotStore = snapshotStore != null
                ? snapshotStore
                : GrowSnapshotStore.Instance != null
                    ? GrowSnapshotStore.Instance
                    : FindFirstObjectByType<GrowSnapshotStore>();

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
        }

        private void HandleSnapshotChanged(GrowChildBootstrapEnvelope bootstrap)
        {
            ApplyPersistedState();
        }

        private void ApplyPersistedState()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(collectedStateKey))
            {
                return;
            }

            isCollected = snapshotStore.GetWorldStateBoolean(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
                worldId,
                collectedStateKey,
                false
            );

            SetTargetsActive(!isCollected);
        }

        private void PersistCollectedState()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(collectedStateKey))
            {
                return;
            }

            snapshotStore.SetWorldStateValue(
                ownerScopeType.ToScopeKey(),
                ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride),
                worldId,
                contentRevision,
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

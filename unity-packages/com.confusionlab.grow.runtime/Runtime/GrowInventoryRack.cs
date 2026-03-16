using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowInventoryRack : MonoBehaviour
    {
        [SerializeField] private GrowInventoryStore inventoryStore;
        [SerializeField] private GrowInventoryItemView itemViewPrefab;
        [SerializeField] private Vector3 localStartPosition = new Vector3(-3.5f, -3.25f, 0f);
        [SerializeField] private Vector3 localSlotSpacing = new Vector3(1.1f, 0f, 0f);

        private readonly List<GrowInventoryItemView> spawnedViews = new List<GrowInventoryItemView>();

        private void OnEnable()
        {
            AttachInventoryStore();
            RebuildViews();
        }

        private void Start()
        {
            AttachInventoryStore();
            RebuildViews();
        }

        private void OnDisable()
        {
            if (inventoryStore != null)
            {
                inventoryStore.InventoryChanged -= HandleInventoryChanged;
            }
        }

        public void RebuildViews()
        {
            ClearViews();

            if (inventoryStore == null || itemViewPrefab == null)
            {
                return;
            }

            var visibleEntries = inventoryStore.Entries
                .Where((entry) => entry.Quantity > 0)
                .ToArray();

            for (var index = 0; index < visibleEntries.Length; index += 1)
            {
                var entry = visibleEntries[index];
                var view = Instantiate(itemViewPrefab, transform);
                var localPosition = localStartPosition + (localSlotSpacing * index);
                view.transform.localPosition = localPosition;
                view.transform.localRotation = Quaternion.identity;
                view.transform.localScale = Vector3.one;
                view.Initialize(inventoryStore, entry.ItemId, entry.Quantity, localPosition);
                spawnedViews.Add(view);
            }
        }

        private void AttachInventoryStore()
        {
            var nextStore = inventoryStore != null
                ? inventoryStore
                : GrowInventoryStore.Instance != null
                    ? GrowInventoryStore.Instance
                    : FindFirstObjectByType<GrowInventoryStore>();

            if (nextStore == null)
            {
                return;
            }

            if (inventoryStore != null)
            {
                inventoryStore.InventoryChanged -= HandleInventoryChanged;
            }

            inventoryStore = nextStore;
            inventoryStore.InventoryChanged -= HandleInventoryChanged;
            inventoryStore.InventoryChanged += HandleInventoryChanged;
        }

        private void HandleInventoryChanged(GrowInventoryStore store)
        {
            RebuildViews();
        }

        private void ClearViews()
        {
            for (var index = 0; index < spawnedViews.Count; index += 1)
            {
                var view = spawnedViews[index];
                if (view == null)
                {
                    continue;
                }

                if (Application.isPlaying)
                {
                    Destroy(view.gameObject);
                }
                else
                {
                    DestroyImmediate(view.gameObject);
                }
            }

            spawnedViews.Clear();
        }
    }
}

using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class InventoryRack : MonoBehaviour
    {
        [SerializeField] private InventoryStore inventoryStore;
        [SerializeField] private InventoryItemView itemViewPrefab;
        [SerializeField] private Camera worldCamera;
        [SerializeField] private bool anchorToViewport = true;
        [SerializeField] private Vector2 viewportAnchor = new Vector2(0.11f, 0.1f);
        [SerializeField] private Vector3 localStartPosition = new Vector3(-3.5f, -3.25f, 0f);
        [SerializeField] private Vector3 localSlotSpacing = new Vector3(1.1f, 0f, 0f);

        private readonly List<InventoryItemView> spawnedViews = new List<InventoryItemView>();
        private float anchorZ;

        private void OnEnable()
        {
            AttachInventoryStore();
            AttachCamera();
            anchorZ = transform.position.z;
            RefreshAnchorPosition();
            RebuildViews();
        }

        private void Start()
        {
            AttachInventoryStore();
            AttachCamera();
            anchorZ = transform.position.z;
            RefreshAnchorPosition();
            RebuildViews();
        }

        private void LateUpdate()
        {
            RefreshAnchorPosition();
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
                : InventoryStore.Instance != null
                    ? InventoryStore.Instance
                    : FindFirstObjectByType<InventoryStore>();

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

        private void AttachCamera()
        {
            if (worldCamera != null)
            {
                return;
            }

            worldCamera = Camera.main != null
                ? Camera.main
                : FindFirstObjectByType<Camera>();
        }

        private void HandleInventoryChanged(InventoryStore store)
        {
            RebuildViews();
        }

        private void RefreshAnchorPosition()
        {
            if (!anchorToViewport)
            {
                return;
            }

            AttachCamera();
            if (worldCamera == null)
            {
                return;
            }

            var depthFromCamera = Mathf.Abs(anchorZ - worldCamera.transform.position.z);
            if (depthFromCamera <= 0.001f)
            {
                depthFromCamera = 10f;
            }

            var anchoredWorldPosition = worldCamera.ViewportToWorldPoint(
                new Vector3(
                    Mathf.Clamp01(viewportAnchor.x),
                    Mathf.Clamp01(viewportAnchor.y),
                    depthFromCamera
                )
            );
            anchoredWorldPosition.z = anchorZ;
            transform.position = anchoredWorldPosition;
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

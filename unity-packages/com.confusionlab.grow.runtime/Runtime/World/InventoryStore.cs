using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class InventoryStore : MonoBehaviour
    {
        [Serializable]
        public sealed class InventoryEntry
        {
            public string ItemId;
            public int Quantity;
        }

        public static InventoryStore Instance { get; private set; }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
        [SerializeField] private string stateKey = "inventoryItems";

        public event Action<InventoryStore> InventoryChanged;

        private readonly Dictionary<string, int> quantityByItemId = new Dictionary<string, int>();
        private readonly List<InventoryEntry> entries = new List<InventoryEntry>();

        public IReadOnlyList<InventoryEntry> Entries => entries;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
        }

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

        private void OnDestroy()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (localWorldStateStore != null)
            {
                localWorldStateStore.StateChanged -= HandleLocalStateChanged;
            }

            if (Instance == this)
            {
                Instance = null;
            }
        }

        public int GetQuantity(string itemId)
        {
            return string.IsNullOrWhiteSpace(itemId) || !quantityByItemId.TryGetValue(itemId, out var quantity)
                ? 0
                : quantity;
        }

        public bool HasItem(string itemId, int minimumQuantity = 1)
        {
            return GetQuantity(itemId) >= Mathf.Max(1, minimumQuantity);
        }

        public bool AddItem(string itemId, int quantity = 1)
        {
            if (string.IsNullOrWhiteSpace(itemId) || quantity <= 0)
            {
                return false;
            }

            quantityByItemId[itemId] = GetQuantity(itemId) + quantity;
            PublishInventory();
            PersistInventory();
            return true;
        }

        public bool ConsumeItem(string itemId, int quantity = 1)
        {
            var nextQuantity = GetQuantity(itemId) - Mathf.Max(1, quantity);
            if (nextQuantity < 0)
            {
                return false;
            }

            if (nextQuantity == 0)
            {
                quantityByItemId.Remove(itemId);
            }
            else
            {
                quantityByItemId[itemId] = nextQuantity;
            }

            PublishInventory();
            PersistInventory();
            return true;
        }

        public void ClearInventory()
        {
            if (quantityByItemId.Count == 0)
            {
                return;
            }

            quantityByItemId.Clear();
            PublishInventory();
            PersistInventory();
        }

        public void RefreshFromSnapshot()
        {
            ApplyFromLocalState();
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

        private void ApplyFromLocalState()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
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
            if (!state.TryGetValue(stateKey, out var valueToken) || valueToken is not JArray itemsArray)
            {
                if (quantityByItemId.Count == 0)
                {
                    return;
                }

                quantityByItemId.Clear();
                PublishInventory();
                return;
            }

            quantityByItemId.Clear();
            foreach (var token in itemsArray.OfType<JObject>())
            {
                var itemId = token.Value<string>("itemId") ?? string.Empty;
                var quantity = token.Value<int?>("quantity") ?? 0;
                if (string.IsNullOrWhiteSpace(itemId) || quantity <= 0)
                {
                    continue;
                }

                quantityByItemId[itemId] = quantity;
            }

            PublishInventory();
        }

        private void PersistInventory()
        {
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(worldId) || string.IsNullOrWhiteSpace(stateKey))
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(
                localWorldStateStore.CurrentFamilyId,
                localWorldStateStore.CurrentChildId,
                ownerScopeIdOverride
            );
            var nextState = localWorldStateStore.GetWorldStateOrEmpty(ownerScopeKey, ownerScopeId, worldId);
            var itemsArray = new JArray(
                quantityByItemId
                    .OrderBy((entry) => entry.Key, StringComparer.Ordinal)
                    .Select((entry) => new JObject
                    {
                        ["itemId"] = entry.Key,
                        ["quantity"] = entry.Value,
                    })
            );

            nextState[stateKey] = itemsArray;
            localWorldStateStore.SaveWorldState(ownerScopeKey, ownerScopeId, worldId, nextState);
        }

        private void PublishInventory()
        {
            entries.Clear();
            entries.AddRange(
                quantityByItemId
                    .OrderBy((entry) => entry.Key, StringComparer.Ordinal)
                    .Select((entry) => new InventoryEntry
                    {
                        ItemId = entry.Key,
                        Quantity = entry.Value,
                    })
            );

            InventoryChanged?.Invoke(this);
        }
    }
}

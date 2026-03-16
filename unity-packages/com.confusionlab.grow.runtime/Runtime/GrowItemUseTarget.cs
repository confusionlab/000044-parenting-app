using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowItemUseTarget : MonoBehaviour
    {
        private enum SuccessWriteMode
        {
            None = 0,
            Bool = 1,
            Counter = 2,
        }

        [Serializable]
        public sealed class ItemUsedEvent : UnityEvent<string> { }

        [SerializeField] private GrowInventoryStore inventoryStore;
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private string acceptedItemId = "apple";
        [SerializeField] private int quantityRequired = 1;
        [SerializeField] private bool consumeOnUse = true;
        [SerializeField] private bool singleUse = true;
        [SerializeField] private bool allowTapToUse = true;
        [SerializeField] private GrowOwnerScopeType ownerScopeType = GrowOwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
        [SerializeField] private string contentRevision = "toy_box_demo_v1";
        [SerializeField] private SuccessWriteMode successWriteMode = SuccessWriteMode.Bool;
        [SerializeField] private string successStateKey = "appleDelivered";
        [SerializeField] private bool successBoolValue = true;
        [SerializeField] private int successCounterIncrement = 1;
        [SerializeField] private UnityEvent onUseSucceeded = new UnityEvent();
        [SerializeField] private UnityEvent onUseFailed = new UnityEvent();
        [SerializeField] private ItemUsedEvent onItemUsed = new ItemUsedEvent();

        public bool CanUseItem(string itemId, int availableQuantity)
        {
            return !string.IsNullOrWhiteSpace(itemId) &&
                itemId == acceptedItemId &&
                availableQuantity >= Mathf.Max(1, quantityRequired);
        }

        public bool TryUseItem(string itemId, GrowInventoryStore storeOverride = null)
        {
            var store = storeOverride ?? inventoryStore ?? GrowInventoryStore.Instance;
            if (singleUse && IsAlreadySatisfied())
            {
                onUseFailed?.Invoke();
                return false;
            }

            var availableQuantity = store != null ? store.GetQuantity(itemId) : 0;
            if (!CanUseItem(itemId, availableQuantity))
            {
                onUseFailed?.Invoke();
                return false;
            }

            if (consumeOnUse && store != null && !store.ConsumeItem(itemId, quantityRequired))
            {
                onUseFailed?.Invoke();
                return false;
            }

            ApplySuccessWrite();
            onUseSucceeded?.Invoke();
            onItemUsed?.Invoke(itemId);
            return true;
        }

        private void OnMouseUpAsButton()
        {
            if (allowTapToUse)
            {
                TryUseItem(acceptedItemId);
            }
        }

        private void ApplySuccessWrite()
        {
            if (successWriteMode == SuccessWriteMode.None || snapshotStore == null || string.IsNullOrWhiteSpace(successStateKey))
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride);

            switch (successWriteMode)
            {
                case SuccessWriteMode.Bool:
                    snapshotStore.SetWorldStateValue(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        contentRevision,
                        successStateKey,
                        new JValue(successBoolValue)
                    );
                    return;
                case SuccessWriteMode.Counter:
                    var nextValue = snapshotStore.GetWorldStateNumber(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        0f
                    ) + Mathf.Max(1, successCounterIncrement);
                    snapshotStore.SetWorldStateValue(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        contentRevision,
                        successStateKey,
                        new JValue(nextValue)
                    );
                    return;
                default:
                    return;
            }
        }

        private bool IsAlreadySatisfied()
        {
            if (snapshotStore == null || string.IsNullOrWhiteSpace(successStateKey))
            {
                return false;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(snapshotStore, ownerScopeIdOverride);

            switch (successWriteMode)
            {
                case SuccessWriteMode.Bool:
                    return snapshotStore.GetWorldStateBoolean(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        false
                    ) == successBoolValue;
                case SuccessWriteMode.Counter:
                    return snapshotStore.GetWorldStateNumber(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        0f
                    ) > 0f;
                default:
                    return false;
            }
        }

        private void OnEnable()
        {
            if (inventoryStore == null)
            {
                inventoryStore = GrowInventoryStore.Instance != null
                    ? GrowInventoryStore.Instance
                    : FindFirstObjectByType<GrowInventoryStore>();
            }

            if (snapshotStore == null)
            {
                snapshotStore = GrowSnapshotStore.Instance != null
                    ? GrowSnapshotStore.Instance
                    : FindFirstObjectByType<GrowSnapshotStore>();
            }
        }
    }
}

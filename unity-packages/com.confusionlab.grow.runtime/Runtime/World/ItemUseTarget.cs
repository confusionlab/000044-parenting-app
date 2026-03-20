using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class ItemUseTarget : MonoBehaviour, IPointerClickHandler
    {
        private enum SuccessWriteMode
        {
            None = 0,
            Bool = 1,
            Counter = 2,
        }

        [Serializable]
        public sealed class ItemUsedEvent : UnityEvent<string> { }

        [SerializeField] private InventoryStore inventoryStore;
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private LocalWorldStateStore localWorldStateStore;
        [SerializeField] private string acceptedItemId = "apple";
        [SerializeField] private int quantityRequired = 1;
        [SerializeField] private bool consumeOnUse = true;
        [SerializeField] private bool singleUse = true;
        [SerializeField] private bool allowTapToUse = true;
        [SerializeField] private OwnerScopeType ownerScopeType = OwnerScopeType.Child;
        [SerializeField] private string ownerScopeIdOverride = string.Empty;
        [SerializeField] private string worldId = "toy_box_demo";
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

        public bool TryUseItem(string itemId, InventoryStore storeOverride = null)
        {
            var store = storeOverride ?? inventoryStore ?? InventoryStore.Instance;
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

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            if (allowTapToUse)
            {
                TryUseItem(acceptedItemId);
            }
        }

        private void ApplySuccessWrite()
        {
            if (successWriteMode == SuccessWriteMode.None || localWorldStateStore == null || string.IsNullOrWhiteSpace(successStateKey))
            {
                return;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(
                localWorldStateStore.CurrentFamilyId,
                localWorldStateStore.CurrentChildId,
                ownerScopeIdOverride
            );

            switch (successWriteMode)
            {
                case SuccessWriteMode.Bool:
                    localWorldStateStore.SetWorldStateValue(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        new JValue(successBoolValue)
                    );
                    return;
                case SuccessWriteMode.Counter:
                    var nextValue = localWorldStateStore.GetWorldStateNumber(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        0f
                    ) + Mathf.Max(1, successCounterIncrement);
                    localWorldStateStore.SetWorldStateValue(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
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
            if (localWorldStateStore == null || string.IsNullOrWhiteSpace(successStateKey))
            {
                return false;
            }

            var ownerScopeKey = ownerScopeType.ToScopeKey();
            var ownerScopeId = ownerScopeType.ResolveOwnerScopeId(
                localWorldStateStore.CurrentFamilyId,
                localWorldStateStore.CurrentChildId,
                ownerScopeIdOverride
            );

            switch (successWriteMode)
            {
                case SuccessWriteMode.Bool:
                    return localWorldStateStore.GetWorldStateBoolean(
                        ownerScopeKey,
                        ownerScopeId,
                        worldId,
                        successStateKey,
                        false
                    ) == successBoolValue;
                case SuccessWriteMode.Counter:
                    return localWorldStateStore.GetWorldStateNumber(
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
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);

            if (inventoryStore == null)
            {
                inventoryStore = InventoryStore.Instance != null
                    ? InventoryStore.Instance
                    : FindFirstObjectByType<InventoryStore>();
            }

            if (snapshotStore == null)
            {
                snapshotStore = SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();
            }

            if (localWorldStateStore == null)
            {
                localWorldStateStore = LocalWorldStateStore.Instance != null
                    ? LocalWorldStateStore.Instance
                    : FindFirstObjectByType<LocalWorldStateStore>();
            }
        }
    }
}

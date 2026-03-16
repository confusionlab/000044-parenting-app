using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider))]
    public sealed class GrowInventoryItemView : MonoBehaviour
    {
        [SerializeField] private GrowDraggable2D draggable;
        [SerializeField] private MeshRenderer[] tintRenderers;
        [SerializeField] private TextMesh labelText;
        [SerializeField] private float dropSearchRadius = 0.75f;

        private GrowInventoryStore inventoryStore;
        private string itemId = string.Empty;
        private int quantity;
        private Vector3 homeLocalPosition;
        private bool wasDragging;

        private void Awake()
        {
            if (draggable == null)
            {
                draggable = GetComponent<GrowDraggable2D>();
            }
        }

        private void Update()
        {
            if (draggable == null)
            {
                return;
            }

            if (!wasDragging && draggable.IsDragging)
            {
                wasDragging = true;
                return;
            }

            if (wasDragging && !draggable.IsDragging)
            {
                wasDragging = false;
                ResolveDrop();
            }
        }

        public void Initialize(
            GrowInventoryStore store,
            string nextItemId,
            int nextQuantity,
            Vector3 nextHomeLocalPosition)
        {
            inventoryStore = store;
            itemId = nextItemId ?? string.Empty;
            quantity = Mathf.Max(0, nextQuantity);
            homeLocalPosition = nextHomeLocalPosition;
            transform.localPosition = homeLocalPosition;
            gameObject.name = "InventoryItem_" + itemId;
            ApplyVisuals();
        }

        private void ResolveDrop()
        {
            if (TryUseOnNearbyTarget())
            {
                return;
            }

            transform.localPosition = homeLocalPosition;
        }

        private bool TryUseOnNearbyTarget()
        {
            var colliders = Physics.OverlapSphere(transform.position, dropSearchRadius);
            for (var index = 0; index < colliders.Length; index += 1)
            {
                var collider = colliders[index];
                if (collider == null || collider.gameObject == gameObject)
                {
                    continue;
                }

                var target = collider.GetComponentInParent<GrowItemUseTarget>();
                if (target != null && target.TryUseItem(itemId, inventoryStore))
                {
                    return true;
                }
            }

            return false;
        }

        private void ApplyVisuals()
        {
            var hashedColor = Color.HSVToRGB(Mathf.Abs(itemId.GetHashCode() % 1000) / 1000f, 0.55f, 0.95f);
            for (var index = 0; index < tintRenderers.Length; index += 1)
            {
                var renderer = tintRenderers[index];
                if (renderer != null && renderer.material != null)
                {
                    renderer.material.color = hashedColor;
                }
            }

            if (labelText != null)
            {
                labelText.text = quantity > 1
                    ? itemId + " x" + quantity
                    : itemId;
            }
        }
    }
}

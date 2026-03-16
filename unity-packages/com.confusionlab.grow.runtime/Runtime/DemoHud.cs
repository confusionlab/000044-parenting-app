using System.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class DemoHud : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private InventoryStore inventoryStore;
        [SerializeField] private BootstrapController bootstrapController;

        private void OnEnable()
        {
            if (snapshotStore == null)
            {
                snapshotStore = SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();
            }

            if (inventoryStore == null)
            {
                inventoryStore = InventoryStore.Instance != null
                    ? InventoryStore.Instance
                    : FindFirstObjectByType<InventoryStore>();
            }

            if (bootstrapController == null)
            {
                bootstrapController = BootstrapController.Instance != null
                    ? BootstrapController.Instance
                    : FindFirstObjectByType<BootstrapController>();
            }
        }

        private void OnGUI()
        {
            GUILayout.BeginArea(new Rect(12f, 12f, 360f, 220f), GUI.skin.box);
            GUILayout.Label("Grow Demo");

            if (snapshotStore?.Child != null)
            {
                GUILayout.Label("Child: " + snapshotStore.Child.Name);
                GUILayout.Label("Character: " + snapshotStore.Child.CharacterDisplayName);
                GUILayout.Label("Unlocks: " + snapshotStore.CurrentSnapshot.UnlockedIds.Count);
            }

            if (snapshotStore?.CurrentSnapshot?.PointTypes != null)
            {
                foreach (var pointType in snapshotStore.CurrentSnapshot.PointTypes)
                {
                    GUILayout.Label(pointType.Name + ": " + snapshotStore.GetBalance(pointType.Id));
                }
            }

            if (inventoryStore?.Entries != null && inventoryStore.Entries.Count > 0)
            {
                GUILayout.Label("Inventory: " + string.Join(", ", inventoryStore.Entries.Select((entry) => entry.ItemId + " x" + entry.Quantity)));
            }
            else
            {
                GUILayout.Label("Inventory: empty");
            }

            if (bootstrapController != null && !string.IsNullOrWhiteSpace(bootstrapController.LastRuntimeError))
            {
                GUILayout.Label("Runtime: " + bootstrapController.LastRuntimeError);
            }

            if (GUILayout.Button("Refresh Snapshot") && snapshotStore != null)
            {
                snapshotStore.RefreshSnapshot();
            }

            GUILayout.EndArea();
        }
    }
}

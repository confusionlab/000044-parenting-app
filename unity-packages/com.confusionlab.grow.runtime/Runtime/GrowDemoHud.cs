using System.Linq;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowDemoHud : MonoBehaviour
    {
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private GrowInventoryStore inventoryStore;
        [SerializeField] private GrowBootstrapController bootstrapController;

        private void OnEnable()
        {
            if (snapshotStore == null)
            {
                snapshotStore = GrowSnapshotStore.Instance != null
                    ? GrowSnapshotStore.Instance
                    : FindFirstObjectByType<GrowSnapshotStore>();
            }

            if (inventoryStore == null)
            {
                inventoryStore = GrowInventoryStore.Instance != null
                    ? GrowInventoryStore.Instance
                    : FindFirstObjectByType<GrowInventoryStore>();
            }

            if (bootstrapController == null)
            {
                bootstrapController = GrowBootstrapController.Instance != null
                    ? GrowBootstrapController.Instance
                    : FindFirstObjectByType<GrowBootstrapController>();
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

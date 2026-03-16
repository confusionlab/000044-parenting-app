using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class GrowCharacterSpawnPoint : MonoBehaviour
    {
        [SerializeField] private GrowSnapshotStore snapshotStore;
        [SerializeField] private GameObject characterPrefab;
        [SerializeField] private bool spawnAsChild = true;

        private GameObject spawnedCharacter;

        private void OnEnable()
        {
            AttachSnapshotStore();
            EnsureCharacter();
        }

        private void Start()
        {
            AttachSnapshotStore();
            EnsureCharacter();
        }

        private void OnDisable()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        private void AttachSnapshotStore()
        {
            var nextStore = snapshotStore != null
                ? snapshotStore
                : GrowSnapshotStore.Instance != null
                    ? GrowSnapshotStore.Instance
                    : FindFirstObjectByType<GrowSnapshotStore>();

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
        }

        private void HandleSnapshotChanged(GrowChildBootstrapEnvelope bootstrap)
        {
            EnsureCharacter();
        }

        private void EnsureCharacter()
        {
            if (characterPrefab == null)
            {
                return;
            }

            if (spawnedCharacter == null)
            {
                spawnedCharacter = spawnAsChild
                    ? Instantiate(characterPrefab, transform)
                    : Instantiate(characterPrefab);

                if (!spawnAsChild)
                {
                    spawnedCharacter.transform.position = transform.position;
                    spawnedCharacter.transform.rotation = transform.rotation;
                }
                else
                {
                    spawnedCharacter.transform.localPosition = Vector3.zero;
                    spawnedCharacter.transform.localRotation = Quaternion.identity;
                }
            }

            var actor = spawnedCharacter.GetComponent<GrowCharacterActor>();
            if (actor != null)
            {
                actor.ApplyCurrentChildProfile();
            }
        }
    }
}

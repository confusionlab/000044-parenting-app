using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterSpawnPoint : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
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
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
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

            var actor = spawnedCharacter.GetComponent<CharacterActor>();
            if (actor != null)
            {
                actor.ApplyCurrentChildProfile();
            }
        }
    }
}

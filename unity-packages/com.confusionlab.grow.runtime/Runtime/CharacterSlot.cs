using System;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [Serializable]
    public sealed class CharacterPrefabEntry
    {
        [SerializeField] private string characterId = string.Empty;
        [SerializeField] private GameObject prefab;

        public string CharacterId => characterId;
        public GameObject Prefab => prefab;
    }

    [DisallowMultipleComponent]
    public sealed class CharacterSlot : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private string defaultCharacterId = "cat";
        [SerializeField] private GameObject defaultPrefab;
        [SerializeField] private CharacterPrefabEntry[] characterPrefabs = Array.Empty<CharacterPrefabEntry>();
        [SerializeField] private bool instantiateAsChild = true;

        private GameObject currentCharacter;
        private GameObject currentPrefab;
        private string currentCharacterId = string.Empty;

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
            var selectedCharacterId = ResolveSelectedCharacterId();
            var nextPrefab = ResolvePrefab(selectedCharacterId, out var resolvedCharacterId);
            if (nextPrefab == null)
            {
                return;
            }

            var needsSwap = currentCharacter == null
                || currentPrefab != nextPrefab
                || !string.Equals(currentCharacterId, resolvedCharacterId, StringComparison.OrdinalIgnoreCase);

            if (needsSwap)
            {
                SwapCharacter(nextPrefab, resolvedCharacterId);
            }

            var actor = currentCharacter != null ? currentCharacter.GetComponent<CharacterActor>() : null;
            actor?.ApplyCurrentChildProfile();
        }

        private string ResolveSelectedCharacterId()
        {
            var selected = snapshotStore?.Child?.SelectedCharacterId ?? string.Empty;
            if (!string.IsNullOrWhiteSpace(selected))
            {
                return selected;
            }

            return defaultCharacterId;
        }

        private GameObject ResolvePrefab(string selectedCharacterId, out string resolvedCharacterId)
        {
            if (!string.IsNullOrWhiteSpace(selectedCharacterId))
            {
                for (var index = 0; index < characterPrefabs.Length; index += 1)
                {
                    var entry = characterPrefabs[index];
                    if (entry == null || entry.Prefab == null || string.IsNullOrWhiteSpace(entry.CharacterId))
                    {
                        continue;
                    }

                    if (string.Equals(entry.CharacterId, selectedCharacterId, StringComparison.OrdinalIgnoreCase))
                    {
                        resolvedCharacterId = entry.CharacterId;
                        return entry.Prefab;
                    }
                }
            }

            if (defaultPrefab != null)
            {
                resolvedCharacterId = string.IsNullOrWhiteSpace(defaultCharacterId)
                    ? selectedCharacterId
                    : defaultCharacterId;
                return defaultPrefab;
            }

            resolvedCharacterId = string.Empty;
            return null;
        }

        private void SwapCharacter(GameObject prefab, string resolvedCharacterId)
        {
            if (currentCharacter != null)
            {
                Destroy(currentCharacter);
            }

            currentCharacter = instantiateAsChild
                ? Instantiate(prefab, transform)
                : Instantiate(prefab);

            if (instantiateAsChild)
            {
                currentCharacter.transform.localPosition = Vector3.zero;
                currentCharacter.transform.localRotation = Quaternion.identity;
            }
            else
            {
                currentCharacter.transform.position = transform.position;
                currentCharacter.transform.rotation = transform.rotation;
            }

            currentPrefab = prefab;
            currentCharacterId = resolvedCharacterId;

            var mover = currentCharacter.GetComponent<CharacterMover2D>();
            mover?.SnapToTransform();
        }
    }
}

using System;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class PersistentMainCharacterBootstrap : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private string defaultCharacterId = "cat";
        [SerializeField] private GameObject defaultPrefab;
        [SerializeField] private CharacterPrefabEntry[] characterPrefabs = Array.Empty<CharacterPrefabEntry>();
        [SerializeField] private bool hideCharacterWhenSceneHasNoSpawnPoint = true;

        private GameObject currentCharacter;
        private GameObject currentPrefab;
        private string currentCharacterId = string.Empty;

        private void OnEnable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            SceneManager.sceneLoaded += HandleSceneLoaded;
            AttachSnapshotStore();
            EnsureCharacterForActiveScene();
        }

        private void Start()
        {
            AttachSnapshotStore();
            EnsureCharacterForActiveScene();
        }

        private void OnDisable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            EnsureCharacterForActiveScene();
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            EnsureCharacterForActiveScene();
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

        private void EnsureCharacterForActiveScene()
        {
            var spawnPoint = FindSpawnPointInActiveScene();
            if (spawnPoint == null)
            {
                if (hideCharacterWhenSceneHasNoSpawnPoint && currentCharacter != null)
                {
                    currentCharacter.SetActive(false);
                }

                return;
            }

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

            if (currentCharacter == null)
            {
                return;
            }

            if (!currentCharacter.activeSelf)
            {
                currentCharacter.SetActive(true);
            }

            ApplySceneConfiguration(spawnPoint);

            var actor = currentCharacter.GetComponent<CharacterActor>();
            actor?.ApplyCurrentChildProfile();
        }

        private CharacterSpawnPoint FindSpawnPointInActiveScene()
        {
            var activeScene = SceneManager.GetActiveScene();
            if (!activeScene.IsValid())
            {
                return null;
            }

            var spawnPoints = FindObjectsByType<CharacterSpawnPoint>(FindObjectsSortMode.None);
            for (var index = 0; index < spawnPoints.Length; index += 1)
            {
                var spawnPoint = spawnPoints[index];
                if (spawnPoint == null || spawnPoint.gameObject.scene != activeScene)
                {
                    continue;
                }

                return spawnPoint;
            }

            return null;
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

            currentCharacter = Instantiate(prefab, transform);
            currentCharacter.name = "MainCharacterRuntime";
            currentPrefab = prefab;
            currentCharacterId = resolvedCharacterId;
        }

        private void ApplySceneConfiguration(CharacterSpawnPoint spawnPoint)
        {
            if (currentCharacter == null || spawnPoint == null)
            {
                return;
            }

            currentCharacter.transform.position = spawnPoint.transform.position;
            currentCharacter.transform.rotation = spawnPoint.transform.rotation;

            var persistedPosition = currentCharacter.GetComponent<PersistedPosition2D>();
            persistedPosition?.ConfigureStateTarget(spawnPoint.WorldId, spawnPoint.StateKey);

            var mover = currentCharacter.GetComponent<CharacterMover2D>();
            mover?.ApplyBounds(spawnPoint.ClampX, spawnPoint.XRange, spawnPoint.ClampY, spawnPoint.YRange);

            persistedPosition?.ApplySavedPosition();
            mover?.SnapToTransform();
        }
    }
}

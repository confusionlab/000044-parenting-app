using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class PersistentMainCharacterBootstrap : MonoBehaviour
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private bool hideCharacterWhenSceneHasNoSpawnPoint = true;
        [SerializeField] private int targetFrameRate = 60;

        private GameObject currentCharacter;

        private void OnEnable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            SceneManager.sceneLoaded += HandleSceneLoaded;
            ApplyFrameRateSettings();
            AttachSnapshotStore();
            AttachSceneCharacter();
            EnsureCharacterForActiveScene();
        }

        private void Start()
        {
            ApplyFrameRateSettings();
            AttachSnapshotStore();
            AttachSceneCharacter();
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
            ApplyFrameRateSettings();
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
            AttachSceneCharacter();
            if (currentCharacter == null)
            {
                return;
            }

            var spawnPoint = FindSpawnPointInActiveScene();
            if (spawnPoint == null)
            {
                if (hideCharacterWhenSceneHasNoSpawnPoint)
                {
                    currentCharacter.SetActive(false);
                }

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

        private void AttachSceneCharacter()
        {
            if (currentCharacter != null)
            {
                return;
            }

            var actor = GetComponentInChildren<CharacterActor>(true);
            if (actor == null)
            {
                Debug.LogWarning("PersistentMainCharacterBootstrap could not find a CharacterActor child in the Bootstrap scene.");
                return;
            }

            currentCharacter = actor.gameObject;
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

        private void ApplyFrameRateSettings()
        {
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = Mathf.Max(1, targetFrameRate);
        }
    }
}

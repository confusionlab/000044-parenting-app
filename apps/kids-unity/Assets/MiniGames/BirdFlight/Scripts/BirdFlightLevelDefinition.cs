using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class BirdFlightLevelDefinition : MonoBehaviour
    {
        [SerializeField] private string levelId = "level_01";
        [SerializeField] private string displayName = "Level 1";
        [SerializeField] private string hintText = "Tap to flap through the breeze.";
        [SerializeField] private Transform spawnPoint;
        [SerializeField] private BirdFlightGoal goal;

        public string LevelId => string.IsNullOrWhiteSpace(levelId) ? gameObject.name : levelId.Trim();
        public string DisplayName => string.IsNullOrWhiteSpace(displayName) ? gameObject.name : displayName.Trim();
        public string HintText => string.IsNullOrWhiteSpace(hintText) ? string.Empty : hintText.Trim();
        public Vector3 SpawnPosition => spawnPoint != null ? spawnPoint.position : transform.position;
        public BirdFlightGoal Goal => goal;

        public void Configure(
            string nextLevelId,
            string nextDisplayName,
            string nextHintText,
            Transform nextSpawnPoint,
            BirdFlightGoal nextGoal)
        {
            levelId = nextLevelId ?? string.Empty;
            displayName = nextDisplayName ?? string.Empty;
            hintText = nextHintText ?? string.Empty;
            spawnPoint = nextSpawnPoint;
            goal = nextGoal;
        }

        private void OnValidate()
        {
            if (spawnPoint == null)
            {
                var resolvedSpawn = transform.Find("SpawnPoint");
                if (resolvedSpawn != null)
                {
                    spawnPoint = resolvedSpawn;
                }
            }

            if (goal == null)
            {
                goal = GetComponentInChildren<BirdFlightGoal>(true);
            }
        }
    }
}

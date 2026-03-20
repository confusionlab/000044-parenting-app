using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [CreateAssetMenu(menuName = "Grow/Bird Flight/Level Catalog", fileName = "BirdFlightLevelCatalog")]
    public sealed class BirdFlightLevelCatalog : ScriptableObject
    {
        [SerializeField] private BirdFlightLevelDefinition[] levelPrefabs = new BirdFlightLevelDefinition[0];

        public int Count => levelPrefabs?.Length ?? 0;

        public BirdFlightLevelDefinition GetLevelPrefab(int index)
        {
            if (levelPrefabs == null || index < 0 || index >= levelPrefabs.Length)
            {
                return null;
            }

            return levelPrefabs[index];
        }
    }
}

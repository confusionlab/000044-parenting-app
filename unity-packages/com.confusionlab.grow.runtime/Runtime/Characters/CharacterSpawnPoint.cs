using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterSpawnPoint : MonoBehaviour
    {
        [SerializeField] private string worldId = string.Empty;
        [SerializeField] private string stateKey = "characterPosition";
        [SerializeField] private bool clampX = true;
        [SerializeField] private Vector2 xRange = new Vector2(-5.1f, 5.1f);
        [SerializeField] private bool clampY = true;
        [SerializeField] private Vector2 yRange = new Vector2(-2.5f, 2.5f);

        public string WorldId => string.IsNullOrWhiteSpace(worldId) ? gameObject.scene.name : worldId.Trim();
        public string StateKey => string.IsNullOrWhiteSpace(stateKey) ? "characterPosition" : stateKey.Trim();
        public bool ClampX => clampX;
        public Vector2 XRange => xRange;
        public bool ClampY => clampY;
        public Vector2 YRange => yRange;
    }
}

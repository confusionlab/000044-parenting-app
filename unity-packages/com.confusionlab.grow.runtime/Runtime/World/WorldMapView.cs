using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WorldMapView : MonoBehaviour
    {
        [SerializeField] private RectTransform mapVisualRoot;
        [SerializeField] private RectTransform buttonsRoot;

        private WorldHudController owner;

        public RectTransform MapVisualRoot => mapVisualRoot;
        public RectTransform ButtonsRoot => buttonsRoot;

        public void Bind(WorldHudController nextOwner)
        {
            owner = nextOwner;

            var interactives = GetComponentsInChildren<WorldHudInteractive>(true);
            for (var index = 0; index < interactives.Length; index += 1)
            {
                interactives[index]?.Bind(owner);
            }

            var sceneButtons = GetComponentsInChildren<WorldMapSceneButton>(true);
            for (var index = 0; index < sceneButtons.Length; index += 1)
            {
                sceneButtons[index]?.Bind(owner);
            }
        }

        public void SetVisible(bool isVisible)
        {
            gameObject.SetActive(isVisible);
        }
    }
}

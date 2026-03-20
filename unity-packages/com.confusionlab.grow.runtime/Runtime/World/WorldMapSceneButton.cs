using System.IO;
using UnityEngine;
using UnityEngine.UI;

#if UNITY_EDITOR
using UnityEditor;
#endif

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Button))]
    public sealed class WorldMapSceneButton : MonoBehaviour
    {
        [SerializeField] private Button button;
        [SerializeField] private string sceneName = string.Empty;
        [SerializeField] private string scenePath = string.Empty;
        [SerializeField] private bool closeMapAfterClick = true;

#if UNITY_EDITOR
        [SerializeField] private SceneAsset sceneAsset;
#endif

        private WorldHudController owner;

        public string SceneName => sceneName;
        public string ScenePath => scenePath;

        private void Reset()
        {
            button = GetComponent<Button>();
        }

        private void OnEnable()
        {
            button ??= GetComponent<Button>();
            if (button == null)
            {
                return;
            }

            button.onClick.RemoveListener(HandleClick);
            button.onClick.AddListener(HandleClick);
        }

        private void OnDisable()
        {
            if (button != null)
            {
                button.onClick.RemoveListener(HandleClick);
            }
        }

        public void Bind(WorldHudController nextOwner)
        {
            owner = nextOwner;
        }

        public void ConfigureScene(string nextSceneName, string nextScenePath)
        {
            sceneName = string.IsNullOrWhiteSpace(nextSceneName) ? string.Empty : nextSceneName.Trim();
            scenePath = string.IsNullOrWhiteSpace(nextScenePath) ? string.Empty : nextScenePath.Trim();
            RefreshLabel();
        }

        private void HandleClick()
        {
            if (owner == null)
            {
                return;
            }

            owner.HandleMapSceneSelection(scenePath, sceneName, closeMapAfterClick);
        }

        private void RefreshLabel()
        {
            var label = GetComponentInChildren<Text>(true);
            if (label == null)
            {
                return;
            }

            if (!string.IsNullOrWhiteSpace(sceneName))
            {
                label.text = sceneName;
            }
        }

#if UNITY_EDITOR
        private void OnValidate()
        {
            button ??= GetComponent<Button>();

            if (sceneAsset != null)
            {
                var nextPath = AssetDatabase.GetAssetPath(sceneAsset);
                if (!string.IsNullOrWhiteSpace(nextPath))
                {
                    scenePath = nextPath;
                    sceneName = Path.GetFileNameWithoutExtension(nextPath);
                }
            }

            RefreshLabel();
        }
#endif
    }
}

using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class SceneBootstrapper : MonoBehaviour
    {
        [SerializeField] private string sceneName = "ToyBoxDemo";

        private void Start()
        {
            if (!string.IsNullOrWhiteSpace(sceneName) && SceneManager.GetActiveScene().name != sceneName)
            {
                SceneManager.LoadScene(sceneName, LoadSceneMode.Single);
            }
        }
    }
}

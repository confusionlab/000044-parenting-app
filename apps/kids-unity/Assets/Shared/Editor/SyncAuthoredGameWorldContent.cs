using System.IO;
using UnityEditor;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class SyncAuthoredGameWorldContent
    {
        private const string SourceRelativePath = "packages/game-world-content/compiled/index.json";
        private const string DestinationRelativePath = "apps/kids-unity/Assets/Worlds/Shared/Resources/Grow/game_world_content.json";

        [MenuItem("Grow/Sync Authored Narrative Content")]
        public static void Sync()
        {
            var repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", ".."));
            var sourcePath = Path.Combine(repoRoot, SourceRelativePath);
            var destinationPath = Path.Combine(repoRoot, DestinationRelativePath);

            if (!File.Exists(sourcePath))
            {
                Debug.LogError("Authored content source was not found at " + sourcePath);
                return;
            }

            Directory.CreateDirectory(Path.GetDirectoryName(destinationPath) ?? string.Empty);
            File.Copy(sourcePath, destinationPath, true);
            AssetDatabase.Refresh();
            Debug.Log("Synced authored narrative content to " + destinationPath);
        }
    }
}

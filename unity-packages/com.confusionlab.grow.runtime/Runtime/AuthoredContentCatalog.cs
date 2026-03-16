using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    internal static class AuthoredContentCatalog
    {
        private const string ResourcePath = "Grow/game_world_content";

        private static bool didAttemptLoad;
        private static AuthoredGameWorldContent content;
        private static readonly Dictionary<string, AuthoredMainCharacterScriptDefinition> mainScriptsByOccasion =
            new Dictionary<string, AuthoredMainCharacterScriptDefinition>();
        private static readonly Dictionary<string, AuthoredPrefabInteractionScriptDefinition> prefabScriptsById =
            new Dictionary<string, AuthoredPrefabInteractionScriptDefinition>();
        private static readonly Dictionary<string, AuthoredCharacterDefinition> charactersById =
            new Dictionary<string, AuthoredCharacterDefinition>();

        public static bool IsLoaded
        {
            get
            {
                EnsureLoaded();
                return content != null;
            }
        }

        public static bool TryGetMainCharacterScript(string occasion, out AuthoredMainCharacterScriptDefinition script)
        {
            EnsureLoaded();
            return mainScriptsByOccasion.TryGetValue(occasion ?? string.Empty, out script);
        }

        public static bool TryGetPrefabInteractionScript(string prefabId, out AuthoredPrefabInteractionScriptDefinition script)
        {
            EnsureLoaded();
            return prefabScriptsById.TryGetValue(prefabId ?? string.Empty, out script);
        }

        public static bool TryGetCharacter(string characterId, out AuthoredCharacterDefinition character)
        {
            EnsureLoaded();
            return charactersById.TryGetValue(characterId ?? string.Empty, out character);
        }

        public static AuthoredCharacterDefinition GetFirstCharacterOrNull()
        {
            EnsureLoaded();
            return content != null && content.Characters.Count > 0 ? content.Characters[0] : null;
        }

        private static void EnsureLoaded()
        {
            if (didAttemptLoad)
            {
                return;
            }

            didAttemptLoad = true;
            mainScriptsByOccasion.Clear();
            prefabScriptsById.Clear();
            charactersById.Clear();

            var json = LoadContentJson();
            if (string.IsNullOrWhiteSpace(json))
            {
                Debug.LogWarning("Grow authored content JSON was not found.");
                return;
            }

            try
            {
                content = JsonConvert.DeserializeObject<AuthoredGameWorldContent>(json);
            }
            catch (JsonException error)
            {
                Debug.LogError("Failed to parse Grow authored content JSON: " + error.Message);
                return;
            }

            if (content == null)
            {
                Debug.LogWarning("Grow authored content JSON was empty.");
                return;
            }

            for (var index = 0; index < content.Scripts.Count; index += 1)
            {
                var script = content.Scripts[index];
                if (script == null || string.IsNullOrWhiteSpace(script.Occasion))
                {
                    continue;
                }

                mainScriptsByOccasion[script.Occasion] = script;
            }

            for (var index = 0; index < content.Prefabs.Count; index += 1)
            {
                var prefab = content.Prefabs[index];
                if (prefab == null || string.IsNullOrWhiteSpace(prefab.Id) || prefab.InteractionScript == null)
                {
                    continue;
                }

                prefabScriptsById[prefab.Id] = prefab.InteractionScript;
            }

            for (var index = 0; index < content.Characters.Count; index += 1)
            {
                var character = content.Characters[index];
                if (character == null || string.IsNullOrWhiteSpace(character.Id))
                {
                    continue;
                }

                charactersById[character.Id] = character;
            }
        }

        private static string LoadContentJson()
        {
            var asset = Resources.Load<TextAsset>(ResourcePath);
            if (asset != null && !string.IsNullOrWhiteSpace(asset.text))
            {
                return asset.text;
            }

#if UNITY_EDITOR
            var packagesPath = Path.GetFullPath(
                Path.Combine(
                    Application.dataPath,
                    "..",
                    "..",
                    "packages",
                    "game-world-content",
                    "compiled",
                    "index.json"
                )
            );
            if (File.Exists(packagesPath))
            {
                return File.ReadAllText(packagesPath);
            }
#endif

            return null;
        }
    }
}

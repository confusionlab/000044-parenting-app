using System.Collections.Generic;
using Newtonsoft.Json;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    internal static class AuthoredNarrativeScriptCatalog
    {
        private const string MainCharacterPrefix = "Grow/narrative_main_";
        private const string PrefabPrefix = "Grow/narrative_prefab_";

        private static readonly Dictionary<string, AuthoredScriptDefinition> mainScriptsByOccasion =
            new Dictionary<string, AuthoredScriptDefinition>();

        private static readonly Dictionary<string, AuthoredScriptDefinition> prefabScriptsById =
            new Dictionary<string, AuthoredScriptDefinition>();

        public static bool TryGetMainCharacterScript(string occasion, out AuthoredScriptDefinition script)
        {
            return TryGetScript(mainScriptsByOccasion, MainCharacterPrefix, occasion, out script);
        }

        public static bool TryGetPrefabInteractionScript(string prefabId, out AuthoredScriptDefinition script)
        {
            return TryGetScript(prefabScriptsById, PrefabPrefix, prefabId, out script);
        }

        private static bool TryGetScript(
            Dictionary<string, AuthoredScriptDefinition> cache,
            string resourcePrefix,
            string key,
            out AuthoredScriptDefinition script
        )
        {
            script = null;
            var normalizedKey = NormalizeKey(key);
            if (string.IsNullOrWhiteSpace(normalizedKey))
            {
                return false;
            }

            if (cache.TryGetValue(normalizedKey, out script))
            {
                return script != null;
            }

            var asset = Resources.Load<TextAsset>(resourcePrefix + normalizedKey);
            if (asset == null || string.IsNullOrWhiteSpace(asset.text))
            {
                cache[normalizedKey] = null;
                return false;
            }

            try
            {
                script = JsonConvert.DeserializeObject<AuthoredScriptDefinition>(asset.text);
                if (script == null || string.IsNullOrWhiteSpace(script.EntryBeatId) || script.Beats == null || script.Beats.Count == 0)
                {
                    Debug.LogWarning("Authored narrative script was empty for key \"" + normalizedKey + "\".");
                    script = null;
                }
            }
            catch (JsonException error)
            {
                Debug.LogError(
                    "Failed to parse authored narrative script \"" + normalizedKey + "\": " + error.Message
                );
                script = null;
            }

            cache[normalizedKey] = script;
            return script != null;
        }

        private static string NormalizeKey(string value)
        {
            return string.IsNullOrWhiteSpace(value) ? string.Empty : value.Trim();
        }
    }
}

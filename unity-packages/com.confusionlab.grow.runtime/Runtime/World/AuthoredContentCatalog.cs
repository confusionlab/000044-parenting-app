using System.Collections.Generic;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    internal static class AuthoredContentCatalog
    {
        private const string ResourcePath = "Grow/AuthoredManifestCatalog";

        private static bool didAttemptLoad;
        private static readonly Dictionary<string, AuthoredCharacterDefinition> charactersById =
            new Dictionary<string, AuthoredCharacterDefinition>();
        private static AuthoredCharacterDefinition firstCharacter;

        public static bool TryGetCharacter(string characterId, out AuthoredCharacterDefinition character)
        {
            EnsureLoaded();
            return charactersById.TryGetValue(characterId ?? string.Empty, out character);
        }

        public static AuthoredCharacterDefinition GetFirstCharacterOrNull()
        {
            EnsureLoaded();
            return firstCharacter;
        }

        private static void EnsureLoaded()
        {
            if (didAttemptLoad)
            {
                return;
            }

            didAttemptLoad = true;
            charactersById.Clear();
            firstCharacter = null;

            var catalog = Resources.Load<AuthoredManifestCatalogAsset>(ResourcePath);
            if (catalog == null)
            {
                Debug.LogWarning("Grow authored manifest catalog asset was not found.");
                return;
            }

            for (var index = 0; index < catalog.characters.Count; index += 1)
            {
                var character = catalog.characters[index];
                if (character == null || string.IsNullOrWhiteSpace(character.id))
                {
                    continue;
                }

                var normalizedId = character.id.Trim();
                var authoredCharacter = new AuthoredCharacterDefinition
                {
                    Id = normalizedId,
                    Name = string.IsNullOrWhiteSpace(character.name) ? normalizedId : character.name.Trim(),
                    Ui = new AuthoredCharacterUiDefinition
                    {
                        SpeechBubbleTone = string.IsNullOrWhiteSpace(character.speechBubbleTone)
                            ? "sunny"
                            : character.speechBubbleTone.Trim(),
                    },
                    ScriptVariables = BuildScriptVariables(character.scriptVariables),
                };

                if (firstCharacter == null || IsPrimaryCharacter(character))
                {
                    firstCharacter = authoredCharacter;
                }

                charactersById[normalizedId] = authoredCharacter;
            }
        }

        private static Dictionary<string, string> BuildScriptVariables(
            List<AuthoredManifestStringRecord> records
        )
        {
            var result = new Dictionary<string, string>();
            if (records == null)
            {
                return result;
            }

            for (var index = 0; index < records.Count; index += 1)
            {
                var record = records[index];
                if (record == null || string.IsNullOrWhiteSpace(record.key))
                {
                    continue;
                }

                result[record.key.Trim()] = record.value ?? string.Empty;
            }

            return result;
        }

        private static bool IsPrimaryCharacter(AuthoredManifestCharacterRecord character)
        {
            return character != null
                && string.Equals(character.kind?.Trim(), "primary", System.StringComparison.OrdinalIgnoreCase);
        }
    }
}

using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEditor;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class ExportAuthoredManifest
    {
        private const string CatalogAssetPath = "Assets/Worlds/Shared/Resources/Grow/AuthoredManifestCatalog.asset";
        private const string DestinationRelativePath = "packages/game-world-content/src/generated.ts";

        [MenuItem("Grow/Export Authored Manifest")]
        public static void Export()
        {
            var catalog = AssetDatabase.LoadAssetAtPath<AuthoredManifestCatalogAsset>(CatalogAssetPath);
            if (catalog == null)
            {
                Debug.LogError("Authored manifest catalog was not found at " + CatalogAssetPath);
                return;
            }

            var repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", ".."));
            var destinationPath = Path.Combine(repoRoot, DestinationRelativePath);
            Directory.CreateDirectory(Path.GetDirectoryName(destinationPath) ?? string.Empty);

            var manifest = new
            {
                characters = catalog.characters.Select(ToCharacterPayload).ToArray(),
                unlocks = catalog.unlocks.Select(ToUnlockPayload).ToArray(),
                exposedWorldParameters = catalog.exposedWorldParameters
                    .Where((parameter) => parameter != null && parameter.exposeToParents)
                    .Select(ToParameterPayload)
                    .ToArray(),
            };

            var json = JsonConvert.SerializeObject(manifest, Formatting.Indented);
            var contents =
                "/* This file is generated from Unity-authored assets. */\n" +
                "export const authoredManifest = " +
                json +
                " as const;\n";

            File.WriteAllText(destinationPath, contents);
            AssetDatabase.Refresh();
            Debug.Log("Exported authored manifest to " + destinationPath);
        }

        private static object ToCharacterPayload(AuthoredManifestCharacterRecord character)
        {
            return new
            {
                id = character?.id?.Trim() ?? string.Empty,
                name = character?.name?.Trim() ?? string.Empty,
                description = character?.description ?? string.Empty,
                kind = string.IsNullOrWhiteSpace(character?.kind) ? "primary" : character.kind.Trim(),
                ui = new
                {
                    speechBubbleTone = string.IsNullOrWhiteSpace(character?.speechBubbleTone)
                        ? "sunny"
                        : character.speechBubbleTone.Trim(),
                },
                scriptVariables = ToDictionary(character?.scriptVariables),
            };
        }

        private static object ToUnlockPayload(AuthoredManifestUnlockRecord unlock)
        {
            return new
            {
                id = unlock?.id?.Trim() ?? string.Empty,
                name = unlock?.name?.Trim() ?? string.Empty,
                theme = unlock?.theme?.Trim() ?? string.Empty,
                ownerScopeType = string.IsNullOrWhiteSpace(unlock?.ownerScopeType)
                    ? "child"
                    : unlock.ownerScopeType.Trim(),
                status = string.IsNullOrWhiteSpace(unlock?.status) ? "active" : unlock.status.Trim(),
                sortOrder = unlock?.sortOrder ?? 0,
                requiresUnlockIds = unlock?.requiresUnlockIds?.Where((value) => !string.IsNullOrWhiteSpace(value)).ToArray()
                    ?? System.Array.Empty<string>(),
                worldId = unlock?.worldId?.Trim() ?? string.Empty,
                objectIds = unlock?.objectIds?.Where((value) => !string.IsNullOrWhiteSpace(value)).ToArray()
                    ?? System.Array.Empty<string>(),
                narrativeCopy = unlock?.narrativeCopy ?? string.Empty,
            };
        }

        private static object ToParameterPayload(AuthoredManifestWorldParameterRecord parameter)
        {
            return new
            {
                key = parameter?.key?.Trim() ?? string.Empty,
                label = parameter?.label?.Trim() ?? string.Empty,
                valueType = string.IsNullOrWhiteSpace(parameter?.valueType) ? "text" : parameter.valueType.Trim(),
                defaultValue = ResolveDefaultValue(parameter),
                options = parameter?.options?.Select((option) => new
                    {
                        value = option?.value?.Trim() ?? string.Empty,
                        label = option?.label?.Trim() ?? string.Empty,
                    })
                    .ToArray() ?? System.Array.Empty<object>(),
                exposeToParents = parameter != null && parameter.exposeToParents,
                ownerScopeType = string.IsNullOrWhiteSpace(parameter?.ownerScopeType)
                    ? "child"
                    : parameter.ownerScopeType.Trim(),
                prefabIds = parameter?.prefabIds?.Where((value) => !string.IsNullOrWhiteSpace(value)).ToArray()
                    ?? System.Array.Empty<string>(),
            };
        }

        private static object ResolveDefaultValue(AuthoredManifestWorldParameterRecord parameter)
        {
            switch (parameter?.valueType?.Trim())
            {
                case "number":
                    var number = parameter.defaultNumberValue;
                    var rounded = Mathf.Round(number);
                    return Mathf.Approximately(number, rounded) ? (int)rounded : number;
                case "toggle":
                    return parameter.defaultToggleValue;
                default:
                    return parameter?.defaultTextValue ?? string.Empty;
            }
        }

        private static Dictionary<string, string> ToDictionary(List<AuthoredManifestStringRecord> records)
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
    }
}

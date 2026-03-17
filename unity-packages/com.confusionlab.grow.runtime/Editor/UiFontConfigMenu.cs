using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class UiFontConfigMenu
    {
        private const string RegularFontPath = "Assets/UI/Fonts/Nunito-Regular.ttf";
        private const string BoldFontPath = "Assets/UI/Fonts/Nunito-Bold.ttf";
        private const string ResourcesFolderPath = "Assets/Resources";
        private const string UiResourcesFolderPath = "Assets/Resources/UI";
        private const string ConfigAssetPath = "Assets/Resources/UI/UiFontConfig.asset";

        [MenuItem("Assets/ConfusionLab/UI/Create Or Update Font Config", false, 14)]
        public static void CreateOrUpdateFontConfig()
        {
            EnsureFolder(ResourcesFolderPath);
            EnsureFolder(UiResourcesFolderPath);

            var config = AssetDatabase.LoadAssetAtPath<UiFontConfig>(ConfigAssetPath);
            if (config == null)
            {
                config = ScriptableObject.CreateInstance<UiFontConfig>();
                AssetDatabase.CreateAsset(config, ConfigAssetPath);
            }

            var regularFont = AssetDatabase.LoadAssetAtPath<Font>(RegularFontPath);
            var boldFont = AssetDatabase.LoadAssetAtPath<Font>(BoldFontPath);
            if (regularFont == null || boldFont == null)
            {
                throw new FileNotFoundException("Expected imported UI font assets in Assets/UI/Fonts.");
            }

            var so = new SerializedObject(config);
            so.FindProperty("regularFont").objectReferenceValue = regularFont;
            so.FindProperty("boldFont").objectReferenceValue = boldFont;
            so.ApplyModifiedPropertiesWithoutUndo();

            UiFontProvider.ResetCache();
            EditorUtility.SetDirty(config);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
        }

        private static void EnsureFolder(string assetPath)
        {
            if (AssetDatabase.IsValidFolder(assetPath))
            {
                return;
            }

            Directory.CreateDirectory(assetPath);
            AssetDatabase.Refresh();
        }
    }
}

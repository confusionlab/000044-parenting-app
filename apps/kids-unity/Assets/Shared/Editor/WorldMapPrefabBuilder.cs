using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class WorldMapPrefabBuilder
    {
        private const string SharedPrefabsRoot = "Assets/Worlds/Shared/Prefabs";
        private const string MapPrefabsRoot = "Assets/Worlds/Shared/Prefabs/Map";
        private const string MapButtonPrefabPath = "Assets/Worlds/Shared/Prefabs/Map/WorldMapSceneButton.prefab";
        private const string MapViewPrefabPath = "Assets/Worlds/Shared/Resources/Grow/WorldMapView.prefab";
        private const string RegularFontPath = "Assets/Shared/Fonts/Nunito-Regular.ttf";
        private const string BoldFontPath = "Assets/Shared/Fonts/Nunito-ExtraBold.ttf";
        private const string BeachScenePath = "Assets/Worlds/Beach/Scenes/Beach.unity";

        [MenuItem("Grow/Rebuild World Map Prefabs")]
        public static void RebuildWorldMapPrefabs()
        {
            EnsureFolder("Assets/Worlds");
            EnsureFolder("Assets/Worlds/Shared");
            EnsureFolder("Assets/Worlds/Shared/Resources");
            EnsureFolder("Assets/Worlds/Shared/Resources/Grow");
            EnsureFolder(SharedPrefabsRoot);
            EnsureFolder(MapPrefabsRoot);

            var fonts = LoadFonts();
            var buttonPrefab = CreateWorldMapSceneButtonPrefab(fonts.regularFont);
            CreateWorldMapViewPrefab(buttonPrefab, fonts.boldFont, fonts.regularFont);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
        }

        private static GameObject CreateWorldMapSceneButtonPrefab(Font font)
        {
            var buttonSprite = AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");

            var root = new GameObject("WorldMapSceneButton", typeof(RectTransform), typeof(Image), typeof(Button), typeof(WorldMapSceneButton));
            var rectTransform = root.GetComponent<RectTransform>();
            rectTransform.anchorMin = new Vector2(0.5f, 0.5f);
            rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
            rectTransform.pivot = new Vector2(0.5f, 0.5f);
            rectTransform.sizeDelta = new Vector2(120f, 120f);

            var image = root.GetComponent<Image>();
            image.sprite = buttonSprite;
            image.type = Image.Type.Simple;
            image.preserveAspect = true;
            image.color = new Color(1f, 0.95f, 0.8f, 1f);

            var button = root.GetComponent<Button>();
            button.targetGraphic = image;

            var labelObject = new GameObject("Label", typeof(RectTransform), typeof(Text));
            labelObject.transform.SetParent(root.transform, false);
            var labelRect = labelObject.GetComponent<RectTransform>();
            labelRect.anchorMin = new Vector2(0f, 0f);
            labelRect.anchorMax = new Vector2(1f, 0f);
            labelRect.pivot = new Vector2(0.5f, 0f);
            labelRect.anchoredPosition = new Vector2(0f, -36f);
            labelRect.sizeDelta = new Vector2(-12f, 28f);

            var label = labelObject.GetComponent<Text>();
            label.font = font;
            label.fontSize = 22;
            label.alignment = TextAnchor.MiddleCenter;
            label.color = new Color(0.17f, 0.23f, 0.3f, 1f);
            label.text = "World";
            label.raycastTarget = false;

            var sceneButton = root.GetComponent<WorldMapSceneButton>();
            sceneButton.ConfigureScene("Beach", BeachScenePath);
            EditorUtility.SetDirty(sceneButton);

            var prefab = PrefabUtility.SaveAsPrefabAsset(root, MapButtonPrefabPath);
            Object.DestroyImmediate(root);
            return prefab;
        }

        private static void CreateWorldMapViewPrefab(GameObject buttonPrefab, Font titleFont, Font labelFont)
        {
            var panelSprite = AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");

            var root = new GameObject("WorldMapView", typeof(RectTransform), typeof(WorldMapView));
            var rootRect = root.GetComponent<RectTransform>();
            rootRect.anchorMin = Vector2.zero;
            rootRect.anchorMax = Vector2.one;
            rootRect.offsetMin = Vector2.zero;
            rootRect.offsetMax = Vector2.zero;

            var backdrop = new GameObject("Backdrop", typeof(RectTransform), typeof(Image), typeof(WorldHudInteractive));
            backdrop.transform.SetParent(root.transform, false);
            var backdropRect = backdrop.GetComponent<RectTransform>();
            backdropRect.anchorMin = Vector2.zero;
            backdropRect.anchorMax = Vector2.one;
            backdropRect.offsetMin = Vector2.zero;
            backdropRect.offsetMax = Vector2.zero;
            var backdropImage = backdrop.GetComponent<Image>();
            backdropImage.sprite = panelSprite;
            backdropImage.color = new Color(0.08f, 0.12f, 0.18f, 0.46f);
            SetWorldHudAction(backdrop.GetComponent<WorldHudInteractive>(), "close_map");

            var mapVisual = new GameObject("MapVisual", typeof(RectTransform), typeof(Image));
            mapVisual.transform.SetParent(root.transform, false);
            var mapRect = mapVisual.GetComponent<RectTransform>();
            mapRect.anchorMin = new Vector2(0.5f, 0.5f);
            mapRect.anchorMax = new Vector2(0.5f, 0.5f);
            mapRect.pivot = new Vector2(0.5f, 0.5f);
            mapRect.sizeDelta = new Vector2(920f, 560f);
            var mapImage = mapVisual.GetComponent<Image>();
            mapImage.sprite = panelSprite;
            mapImage.type = Image.Type.Simple;
            mapImage.preserveAspect = true;
            mapImage.color = new Color(0.98f, 0.95f, 0.86f, 1f);

            var titleObject = new GameObject("Title", typeof(RectTransform), typeof(Text));
            titleObject.transform.SetParent(mapVisual.transform, false);
            var titleRect = titleObject.GetComponent<RectTransform>();
            titleRect.anchorMin = new Vector2(0.5f, 1f);
            titleRect.anchorMax = new Vector2(0.5f, 1f);
            titleRect.pivot = new Vector2(0.5f, 1f);
            titleRect.anchoredPosition = new Vector2(0f, -18f);
            titleRect.sizeDelta = new Vector2(340f, 44f);
            var title = titleObject.GetComponent<Text>();
            title.font = titleFont;
            title.fontSize = 30;
            title.alignment = TextAnchor.MiddleCenter;
            title.color = new Color(0.17f, 0.24f, 0.32f, 1f);
            title.text = "Map";
            title.raycastTarget = false;

            var buttonsRoot = new GameObject("ButtonsRoot", typeof(RectTransform));
            buttonsRoot.transform.SetParent(mapVisual.transform, false);
            var buttonsRect = buttonsRoot.GetComponent<RectTransform>();
            buttonsRect.anchorMin = Vector2.zero;
            buttonsRect.anchorMax = Vector2.one;
            buttonsRect.offsetMin = new Vector2(40f, 40f);
            buttonsRect.offsetMax = new Vector2(-40f, -56f);

            if (buttonPrefab != null)
            {
                var sampleButton = PrefabUtility.InstantiatePrefab(buttonPrefab) as GameObject;
                if (sampleButton != null)
                {
                    sampleButton.name = "BeachButton";
                    sampleButton.transform.SetParent(buttonsRoot.transform, false);
                    var sampleRect = sampleButton.GetComponent<RectTransform>();
                    sampleRect.anchorMin = new Vector2(0.5f, 0.5f);
                    sampleRect.anchorMax = new Vector2(0.5f, 0.5f);
                    sampleRect.anchoredPosition = new Vector2(0f, -12f);

                    var text = sampleButton.GetComponentInChildren<Text>(true);
                    if (text != null)
                    {
                        text.font = labelFont;
                        text.text = "Beach";
                    }
                }
            }

            var closeButton = new GameObject("CloseButton", typeof(RectTransform), typeof(Image), typeof(Button), typeof(WorldHudInteractive));
            closeButton.transform.SetParent(mapVisual.transform, false);
            var closeRect = closeButton.GetComponent<RectTransform>();
            closeRect.anchorMin = new Vector2(1f, 1f);
            closeRect.anchorMax = new Vector2(1f, 1f);
            closeRect.pivot = new Vector2(1f, 1f);
            closeRect.anchoredPosition = new Vector2(-18f, -18f);
            closeRect.sizeDelta = new Vector2(44f, 44f);
            var closeImage = closeButton.GetComponent<Image>();
            closeImage.sprite = panelSprite;
            closeImage.color = new Color(0.91f, 0.74f, 0.5f, 1f);
            closeButton.GetComponent<Button>().targetGraphic = closeImage;
            SetWorldHudAction(closeButton.GetComponent<WorldHudInteractive>(), "close_map");

            var closeLabelObject = new GameObject("Label", typeof(RectTransform), typeof(Text));
            closeLabelObject.transform.SetParent(closeButton.transform, false);
            var closeLabelRect = closeLabelObject.GetComponent<RectTransform>();
            closeLabelRect.anchorMin = Vector2.zero;
            closeLabelRect.anchorMax = Vector2.one;
            closeLabelRect.offsetMin = Vector2.zero;
            closeLabelRect.offsetMax = Vector2.zero;
            var closeLabel = closeLabelObject.GetComponent<Text>();
            closeLabel.font = titleFont;
            closeLabel.fontSize = 24;
            closeLabel.alignment = TextAnchor.MiddleCenter;
            closeLabel.color = new Color(0.22f, 0.22f, 0.22f, 1f);
            closeLabel.text = "X";
            closeLabel.raycastTarget = false;

            var mapView = root.GetComponent<WorldMapView>();
            SetObjectReference(mapView, "mapVisualRoot", mapRect);
            SetObjectReference(mapView, "buttonsRoot", buttonsRect);

            PrefabUtility.SaveAsPrefabAsset(root, MapViewPrefabPath);
            Object.DestroyImmediate(root);
        }

        private static void SetWorldHudAction(WorldHudInteractive interactive, string actionId)
        {
            var serializedObject = new SerializedObject(interactive);
            serializedObject.FindProperty("defaultActionId").stringValue = actionId;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(interactive);
        }

        private static void SetObjectReference(Object target, string propertyName, Object value)
        {
            var serializedObject = new SerializedObject(target);
            serializedObject.FindProperty(propertyName).objectReferenceValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static (Font regularFont, Font boldFont) LoadFonts()
        {
            var regularFont = AssetDatabase.LoadAssetAtPath<Font>(RegularFontPath) ??
                AssetDatabase.GetBuiltinExtraResource<Font>("Arial.ttf");
            var boldFont = AssetDatabase.LoadAssetAtPath<Font>(BoldFontPath) ?? regularFont;
            return (regularFont, boldFont);
        }

        private static void EnsureFolder(string assetPath)
        {
            if (AssetDatabase.IsValidFolder(assetPath))
            {
                return;
            }

            var parentPath = Path.GetDirectoryName(assetPath)?.Replace("\\", "/");
            if (!string.IsNullOrWhiteSpace(parentPath) && !AssetDatabase.IsValidFolder(parentPath))
            {
                EnsureFolder(parentPath);
            }

            AssetDatabase.CreateFolder(parentPath ?? "Assets", Path.GetFileName(assetPath));
        }
    }
}

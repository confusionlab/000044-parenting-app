using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class UiPreviewSceneMenu
    {
        private static readonly Color BackgroundColor = Color.white;
        private static readonly Color InkColor = ParseColor("#45391F", new Color(0.27058825f, 0.22352941f, 0.12156863f, 1f));
        private static readonly Color PaperColor = ParseColor("#E0D2B2", new Color(0.8803f, 0.82311f, 0.6997f, 1f));
        private static readonly Color DoneButtonColor = ParseColor("#E59C00", new Color(0.8980392f, 0.6117647f, 0f, 1f));
        private static readonly Vector2 PreviewCardSize = new Vector2(ActionCardView.EditorPreviewWidth, ActionCardView.EditorPreviewHeight);

        private const string ActionCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_action_card_sm.prefab";
        private const string PreviewScenePath = "Assets/Scenes/UiPreview.unity";

        [MenuItem("Assets/ConfusionLab/UI/Create UI Preview Scene", false, 12)]
        public static void CreateUiPreviewSceneMenuItem()
        {
            CreateOrUpdateUiPreviewScene();
        }

        public static void CreateOrUpdateUiPreviewScene()
        {
            var actionCardPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ActionCardPrefabPath);
            if (actionCardPrefab == null)
            {
                throw new FileNotFoundException("UI preview scene requires ui_action_card_sm.prefab.", ActionCardPrefabPath);
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            scene.name = "UiPreview";

            CreateCamera();

            var canvasObject = new GameObject("UiPreviewCanvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            var canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 100;

            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1366f, 1024f);
            scaler.matchWidthOrHeight = 0.5f;

            var canvasRect = canvasObject.GetComponent<RectTransform>();
            Stretch(canvasRect);

            var background = CreateUiObject("Background", canvasRect);
            Stretch(background);
            var backgroundImage = background.gameObject.AddComponent<Image>();
            backgroundImage.color = BackgroundColor;

            var cardsColumn = CreateUiObject("ActionCards", background);
            Stretch(cardsColumn, 80f, 80f, 80f, 80f);
            var cardLayout = cardsColumn.gameObject.AddComponent<GridLayoutGroup>();
            cardLayout.cellSize = PreviewCardSize;
            cardLayout.spacing = new Vector2(ActionCardView.GridGap, ActionCardView.GridGap);
            cardLayout.padding = new RectOffset(0, 0, 0, 0);
            cardLayout.startAxis = GridLayoutGroup.Axis.Horizontal;
            cardLayout.startCorner = GridLayoutGroup.Corner.UpperLeft;
            cardLayout.childAlignment = TextAnchor.UpperLeft;
            cardLayout.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            cardLayout.constraintCount = ActionCardView.GridColumnCount;

            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Eat Avocado", "+3 Food Points", "Done", DoneButtonColor, true);

            EnsureDirectoryForAsset(PreviewScenePath);
            EditorSceneManager.SaveScene(scene, PreviewScenePath);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            EditorSceneManager.OpenScene(PreviewScenePath, OpenSceneMode.Single);
        }

        private static void CreateCamera()
        {
            var cameraObject = new GameObject("Main Camera", typeof(Camera));
            cameraObject.tag = "MainCamera";

            var camera = cameraObject.GetComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = BackgroundColor;
            camera.orthographic = true;
            camera.orthographicSize = 5f;
            camera.nearClipPlane = 0.3f;
            camera.farClipPlane = 1000f;
        }

        private static void CreateActionCardPreview(
            Transform parent,
            GameObject actionCardPrefab,
            string title,
            string points,
            string buttonLabel,
            Color buttonColor,
            bool isEnabled)
        {
            var actionCardObject = (GameObject)PrefabUtility.InstantiatePrefab(actionCardPrefab, parent);
            var actionCard = actionCardObject.GetComponent<ActionCardView>();
            actionCard.name = title.Replace(" ", string.Empty) + "Card";
            actionCard.ApplyTypography();
            actionCard.SetBackgroundColor(PaperColor);
            actionCard.SetContent(title, points);
            actionCard.SetButtonVisuals(buttonLabel, buttonColor, isEnabled ? Color.white : InkColor, isEnabled);
            actionCard.SetButtonSize(ActionCardView.ComputeButtonSize(PreviewCardSize.x));

            var layout = actionCard.GetComponent<LayoutElement>();
            if (layout != null)
            {
                layout.minWidth = PreviewCardSize.x;
                layout.preferredWidth = PreviewCardSize.x;
                layout.flexibleWidth = 0f;
                layout.minHeight = PreviewCardSize.y;
                layout.preferredHeight = PreviewCardSize.y;
                layout.flexibleHeight = 0f;
            }
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle fontStyle, Color color, TextAnchor alignment)
        {
            var textObject = CreateUiObject(name, parent);
            var text = textObject.gameObject.AddComponent<Text>();
            text.text = value;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = alignment;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
            UiFontProvider.ApplyFont(text, fontStyle);
            return text;
        }

        private static RectTransform CreateUiObject(string name, Transform parent)
        {
            var gameObject = new GameObject(name, typeof(RectTransform));
            gameObject.transform.SetParent(parent, false);
            return gameObject.GetComponent<RectTransform>();
        }

        private static void EnsureDirectoryForAsset(string assetPath)
        {
            var directory = Path.GetDirectoryName(assetPath);
            if (!string.IsNullOrWhiteSpace(directory) && !AssetDatabase.IsValidFolder(directory))
            {
                Directory.CreateDirectory(directory);
                AssetDatabase.Refresh();
            }
        }

        private static void ClearChildren(Transform parent)
        {
            for (var index = parent.childCount - 1; index >= 0; index -= 1)
            {
                Object.DestroyImmediate(parent.GetChild(index).gameObject);
            }
        }

        private static void Stretch(RectTransform rectTransform, float left = 0f, float right = 0f, float top = 0f, float bottom = 0f)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.one;
            rectTransform.offsetMin = new Vector2(left, bottom);
            rectTransform.offsetMax = new Vector2(-right, -top);
        }

        private static Color ParseColor(string html, Color fallback)
        {
            return ColorUtility.TryParseHtmlString(html, out var color) ? color : fallback;
        }
    }
}

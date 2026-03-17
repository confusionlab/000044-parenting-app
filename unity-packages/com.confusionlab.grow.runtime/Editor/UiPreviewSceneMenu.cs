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
        private static readonly Color BackgroundColor = ParseColor("#BFAF8A", new Color(0.75f, 0.69f, 0.54f, 1f));
        private static readonly Color InkColor = ParseColor("#4D3A1C", new Color(0.3f, 0.23f, 0.11f, 1f));
        private static readonly Color InkSoftColor = ParseColor("#5B4521", new Color(0.36f, 0.27f, 0.13f, 1f));
        private static readonly Color PaperColor = ParseColor("#E0D2B2", new Color(0.8803f, 0.82311f, 0.6997f, 1f));
        private static readonly Color DoneButtonColor = ParseColor("#E59C00", new Color(0.8980392f, 0.6117647f, 0f, 1f));
        private static readonly Color MutedButtonColor = ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f));
        private static readonly Vector2 PreviewCardSize = ActionCardView.ComputeGridCardSize(1174f);

        private const string ActionCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_action_card_default.prefab";
        private const string ButtonPrefabPath = "Assets/UI/Prefabs/Buttons/ui_button_default.prefab";
        private const string PreviewScenePath = "Assets/Scenes/UiPreview.unity";

        [MenuItem("Assets/ConfusionLab/UI/Create UI Preview Scene", false, 12)]
        public static void CreateUiPreviewSceneMenuItem()
        {
            CreateOrUpdateUiPreviewScene();
        }

        public static void CreateOrUpdateUiPreviewScene()
        {
            var actionCardPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ActionCardPrefabPath);
            var buttonPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ButtonPrefabPath);

            if (actionCardPrefab == null)
            {
                throw new FileNotFoundException("UI preview scene requires ui_action_card_default.prefab.", ActionCardPrefabPath);
            }

            if (buttonPrefab == null)
            {
                throw new FileNotFoundException("Card preview scene requires ui_button_default.prefab.", ButtonPrefabPath);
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

            var stage = CreateUiObject("Stage", background);
            Stretch(stage, 96f, 96f, 88f, 88f);

            var header = CreateText(stage, "Header", "UI Preview", 44, FontStyle.Bold, Color.white, TextAnchor.UpperLeft);
            StretchTop(header.rectTransform, 0f, 0f, 0f, 52f);

            var subheader = CreateText(stage, "Subheader", "Editor-visible samples using the shared card and button prefabs.", 24, FontStyle.Normal, new Color(1f, 1f, 1f, 0.85f), TextAnchor.UpperLeft);
            StretchTop(subheader.rectTransform, 0f, 0f, 64f, 32f);

            var cardsColumn = CreateUiObject("ActionCards", stage);
            Stretch(cardsColumn, 0f, 0f, 132f, 0f);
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
            CreateActionCardPreview(cardsColumn, actionCardPrefab, "Brush Teeth", "+1 Health Point", "Wait", MutedButtonColor, false);

            var buttonRow = CreateUiObject("ButtonRow", stage);
            StretchBottom(buttonRow, 0f, 0f, 0f, 112f);
            var buttonLayout = buttonRow.gameObject.AddComponent<HorizontalLayoutGroup>();
            buttonLayout.spacing = 24;
            buttonLayout.childControlHeight = true;
            buttonLayout.childControlWidth = false;
            buttonLayout.childForceExpandWidth = false;
            buttonLayout.childForceExpandHeight = true;
            buttonLayout.childAlignment = TextAnchor.MiddleLeft;

            CreateStandaloneButton(buttonRow, buttonPrefab, "Done", DoneButtonColor, true);
            CreateStandaloneButton(buttonRow, buttonPrefab, "Wait", MutedButtonColor, false);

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
            actionCard.SetUiFont(UiFontProvider.GetRoundedUiFont());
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

        private static void CreateStandaloneButton(Transform parent, GameObject buttonPrefab, string label, Color backgroundColor, bool isEnabled)
        {
            var buttonObject = (GameObject)PrefabUtility.InstantiatePrefab(buttonPrefab, parent);
            var button = buttonObject.GetComponent<ButtonView>();
            button.name = label + "Button";
            button.SetBackgroundColor(backgroundColor);
            button.SetLabelColor(isEnabled ? Color.white : InkColor);
            button.SetLabel(label);
            button.ButtonComponent.interactable = isEnabled;

            var layout = button.GetComponent<LayoutElement>();
            if (layout != null)
            {
                layout.minWidth = 224f;
                layout.preferredWidth = 288f;
                layout.minHeight = 112f;
                layout.preferredHeight = 112f;
            }
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle fontStyle, Color color, TextAnchor alignment)
        {
            var textObject = CreateUiObject(name, parent);
            var text = textObject.gameObject.AddComponent<Text>();
            text.font = UiFontProvider.GetRoundedUiFont();
            text.text = value;
            text.fontSize = fontSize;
            text.fontStyle = fontStyle;
            text.color = color;
            text.alignment = alignment;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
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

        private static void StretchTop(RectTransform rectTransform, float left, float right, float top, float height)
        {
            rectTransform.anchorMin = new Vector2(0f, 1f);
            rectTransform.anchorMax = new Vector2(1f, 1f);
            rectTransform.pivot = new Vector2(0.5f, 1f);
            rectTransform.offsetMin = new Vector2(left, -(top + height));
            rectTransform.offsetMax = new Vector2(-right, -top);
        }

        private static void StretchBottom(RectTransform rectTransform, float left, float right, float bottom, float height)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = new Vector2(1f, 0f);
            rectTransform.pivot = new Vector2(0.5f, 0f);
            rectTransform.offsetMin = new Vector2(left, bottom);
            rectTransform.offsetMax = new Vector2(-right, bottom + height);
        }

        private static void AnchorBottomRight(RectTransform rectTransform, float right, float bottom)
        {
            rectTransform.anchorMin = new Vector2(1f, 0f);
            rectTransform.anchorMax = new Vector2(1f, 0f);
            rectTransform.pivot = new Vector2(1f, 0f);
            rectTransform.anchoredPosition = new Vector2(-right, bottom);
        }

        private static Color ParseColor(string html, Color fallback)
        {
            return ColorUtility.TryParseHtmlString(html, out var color) ? color : fallback;
        }
    }
}

using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class ActionCardViewMenu
    {
        private static readonly Color CardBaseColor = new Color(0.8803f, 0.82311f, 0.6997f, 1f);
        private static readonly Color InkColor = new Color(0.27058825f, 0.22352941f, 0.12156863f, 1f);
        private static readonly Color InkSoftColor = new Color(0.27058825f, 0.22352941f, 0.12156863f, 1f);
        private static readonly Color DoneButtonColor = new Color(0.8980392f, 0.6117647f, 0f, 1f);
        private static readonly Vector2 ActionCardSize = new Vector2(ActionCardView.EditorPreviewWidth, ActionCardView.EditorPreviewHeight);
        private static readonly Vector2 ActionButtonSize = ActionCardView.ComputeButtonSize(ActionCardView.EditorPreviewWidth);
        private static readonly Vector2 DemoImageSize = new Vector2(195f, 224f);

        private const string CardPrefabPath = "Assets/UI/Prefabs/Cards/ui_card_sm.prefab";
        private const string ButtonPrefabPath = "Assets/UI/Prefabs/Buttons/ui_button_sm.prefab";
        private const string ActionCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_action_card_sm.prefab";
        private const string DemoImagePath = "Assets/UI/Sprites/demo/demo-img.png";
        private const string ButtonRowNodeName = "ButtonRow";

        [MenuItem("GameObject/ConfusionLab/UI/Action Card", false, 12)]
        private static void CreateActionCard(MenuCommand menuCommand)
        {
            var actionCardObject = CreateActionCardObject("ActionCard");
            if (menuCommand.context is GameObject parentObject)
            {
                GameObjectUtility.SetParentAndAlign(actionCardObject, parentObject);
            }

            Undo.RegisterCreatedObjectUndo(actionCardObject, "Create Action Card");
            Selection.activeGameObject = actionCardObject;
        }

        [MenuItem("Assets/ConfusionLab/UI/Create Default Action Card Prefab", false, 12)]
        public static void CreateDefaultActionCardPrefabMenu()
        {
            CreateOrUpdateDefaultActionCardPrefab();
        }

        public static void CreateOrUpdateDefaultActionCardPrefab()
        {
            var root = CreateActionCardObject("ui_action_card_sm");
            try
            {
                var directory = Path.GetDirectoryName(ActionCardPrefabPath);
                if (!string.IsNullOrWhiteSpace(directory) && !AssetDatabase.IsValidFolder(directory))
                {
                    Directory.CreateDirectory(directory);
                    AssetDatabase.Refresh();
                }

                PrefabUtility.SaveAsPrefabAsset(root, ActionCardPrefabPath);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        private static GameObject CreateActionCardObject(string name)
        {
            var cardPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(CardPrefabPath);
            var buttonPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ButtonPrefabPath);
            var demoImageSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DemoImagePath);
            if (cardPrefab == null)
            {
                throw new FileNotFoundException("Action card prefab requires ui_card_sm.prefab.", CardPrefabPath);
            }

            if (buttonPrefab == null)
            {
                throw new FileNotFoundException("Action card prefab requires ui_button_sm.prefab.", ButtonPrefabPath);
            }

            if (demoImageSprite == null)
            {
                throw new FileNotFoundException("Action card prefab requires demo-img.png as a UI sprite.", DemoImagePath);
            }

            var root = (GameObject)PrefabUtility.InstantiatePrefab(cardPrefab);
            root.name = name;

            var rectTransform = root.GetComponent<RectTransform>();
            rectTransform.sizeDelta = ActionCardSize;

            var layout = root.GetComponent<LayoutElement>();
            if (layout == null)
            {
                layout = root.AddComponent<LayoutElement>();
            }

            layout.minWidth = ActionCardSize.x;
            layout.preferredWidth = ActionCardSize.x;
            layout.flexibleWidth = 0f;
            layout.minHeight = ActionCardSize.y;
            layout.preferredHeight = ActionCardSize.y;
            layout.flexibleHeight = 0f;

            var cardView = root.GetComponent<CardView>();
            cardView.SetBackgroundColor(CardBaseColor);
            cardView.SetContentPadding(new Vector4(16f, 16f, 16f, 16f));

            var content = cardView.ContentRoot;
            RemoveComponentIfPresent<VerticalLayoutGroup>(content.gameObject);
            RemoveComponentIfPresent<HorizontalLayoutGroup>(content.gameObject);
            RemoveComponentIfPresent<ContentSizeFitter>(content.gameObject);

            ClearChildren(content);
            var contentLayout = content.gameObject.AddComponent<VerticalLayoutGroup>();
            contentLayout.spacing = 16f;
            contentLayout.childAlignment = TextAnchor.UpperLeft;
            contentLayout.childControlWidth = true;
            contentLayout.childControlHeight = true;
            contentLayout.childForceExpandWidth = true;
            contentLayout.childForceExpandHeight = false;

            var textContainer = CreateLayoutContainer(content, "TextContainer");
            var textContainerLayout = textContainer.gameObject.AddComponent<VerticalLayoutGroup>();
            textContainerLayout.padding = new RectOffset(16, 16, 8, 8);
            textContainerLayout.spacing = 0f;
            textContainerLayout.childAlignment = TextAnchor.UpperLeft;
            textContainerLayout.childControlWidth = true;
            textContainerLayout.childControlHeight = true;
            textContainerLayout.childForceExpandWidth = false;
            textContainerLayout.childForceExpandHeight = false;

            var title = CreateText(textContainer, "Title", "Eat Avocado", 48, FontStyle.Bold, InkColor, TextAnchor.UpperLeft);
            title.lineSpacing = 1f;
            title.alignByGeometry = true;
            title.verticalOverflow = VerticalWrapMode.Overflow;
            SetDynamicLayoutHeight(title.rectTransform);

            var points = CreateText(textContainer, "Points", "+3 Food Points", 25, FontStyle.Normal, InkSoftColor, TextAnchor.UpperLeft);
            points.lineSpacing = 1f;
            SetLayoutHeight(points.rectTransform, 32f, 32f);

            var imageContainer = CreateLayoutContainer(content, "ImageContainer");
            var imageContainerLayoutElement = imageContainer.gameObject.AddComponent<LayoutElement>();
            imageContainerLayoutElement.minHeight = DemoImageSize.y;
            imageContainerLayoutElement.preferredHeight = DemoImageSize.y;
            imageContainerLayoutElement.flexibleHeight = 0f;
            var imageContainerLayout = imageContainer.gameObject.AddComponent<HorizontalLayoutGroup>();
            imageContainerLayout.padding = new RectOffset(0, 0, 0, 0);
            imageContainerLayout.spacing = 0f;
            imageContainerLayout.childAlignment = TextAnchor.MiddleCenter;
            imageContainerLayout.childControlWidth = false;
            imageContainerLayout.childControlHeight = false;
            imageContainerLayout.childForceExpandWidth = true;
            imageContainerLayout.childForceExpandHeight = false;

            CreateDemoImage(imageContainer, demoImageSprite);

            var buttonRow = CreateLayoutContainer(content, ButtonRowNodeName);
            var buttonRowLayoutElement = buttonRow.gameObject.AddComponent<LayoutElement>();
            buttonRowLayoutElement.flexibleHeight = 0f;
            buttonRowLayoutElement.minHeight = ActionButtonSize.y;
            buttonRowLayoutElement.preferredHeight = ActionButtonSize.y;
            var buttonRowLayout = buttonRow.gameObject.AddComponent<HorizontalLayoutGroup>();
            buttonRowLayout.spacing = 0f;
            buttonRowLayout.padding = new RectOffset(0, 0, 0, 0);
            buttonRowLayout.childAlignment = TextAnchor.LowerRight;
            buttonRowLayout.childControlWidth = false;
            buttonRowLayout.childControlHeight = false;
            buttonRowLayout.childForceExpandWidth = false;
            buttonRowLayout.childForceExpandHeight = false;

            var buttonObject = (GameObject)PrefabUtility.InstantiatePrefab(buttonPrefab, buttonRow);
            buttonObject.name = "ActionButton";
            var buttonView = buttonObject.GetComponent<ButtonView>();
            buttonView.SetColors(DoneButtonColor, Color.white);
            buttonView.SetLabel("Done");
            buttonView.ConfigureAuthoringLayout(new Vector4(20f, 0f, 20f, 6f), 32, FontStyle.Bold, TextAnchor.MiddleCenter, new Vector2(24f, 24f), 12f);
            buttonView.SetPreferredSize(ActionButtonSize);

            var actionCardView = root.GetComponent<ActionCardView>();
            if (actionCardView == null)
            {
                actionCardView = root.AddComponent<ActionCardView>();
            }

            actionCardView.ApplyTypography();
            actionCardView.SetContent("Eat Avocado", "+3 Food Points");
            actionCardView.SetButtonVisuals("Done", DoneButtonColor, Color.white, true);
            return root;
        }

        private static void CreateDemoImage(Transform parent, Sprite sprite)
        {
            var imageObject = new GameObject("Image", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image), typeof(LayoutElement));
            imageObject.transform.SetParent(parent, false);

            var imageRect = imageObject.GetComponent<RectTransform>();
            imageRect.sizeDelta = DemoImageSize;

            var image = imageObject.GetComponent<Image>();
            image.sprite = sprite;
            image.type = Image.Type.Simple;
            image.preserveAspect = true;
            image.raycastTarget = false;

            var layout = imageObject.GetComponent<LayoutElement>();
            layout.minWidth = DemoImageSize.x;
            layout.preferredWidth = DemoImageSize.x;
            layout.minHeight = DemoImageSize.y;
            layout.preferredHeight = DemoImageSize.y;
            layout.flexibleWidth = 0f;
            layout.flexibleHeight = 0f;
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle fontStyle, Color color, TextAnchor alignment)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Text));
            textObject.transform.SetParent(parent, false);

            var text = textObject.GetComponent<Text>();
            text.text = value;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = alignment;
            text.supportRichText = false;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
            UiFontProvider.ApplyFont(text, fontStyle);
            return text;
        }

        private static RectTransform CreateLayoutContainer(Transform parent, string name)
        {
            var container = new GameObject(name, typeof(RectTransform));
            container.transform.SetParent(parent, false);
            return container.GetComponent<RectTransform>();
        }

        private static void ClearChildren(Transform parent)
        {
            for (var index = parent.childCount - 1; index >= 0; index -= 1)
            {
                Object.DestroyImmediate(parent.GetChild(index).gameObject);
            }
        }

        private static void RemoveComponentIfPresent<T>(GameObject target) where T : Component
        {
            var component = target.GetComponent<T>();
            if (component != null)
            {
                Object.DestroyImmediate(component);
            }
        }

        private static void SetLayoutHeight(RectTransform rectTransform, float minHeight, float preferredHeight)
        {
            var layout = rectTransform.gameObject.GetComponent<LayoutElement>();
            if (layout == null)
            {
                layout = rectTransform.gameObject.AddComponent<LayoutElement>();
            }

            layout.minHeight = minHeight;
            layout.preferredHeight = preferredHeight;
            layout.flexibleHeight = 0f;
        }

        private static void SetDynamicLayoutHeight(RectTransform rectTransform)
        {
            var layout = rectTransform.gameObject.GetComponent<LayoutElement>();
            if (layout == null)
            {
                layout = rectTransform.gameObject.AddComponent<LayoutElement>();
            }

            layout.minHeight = -1f;
            layout.preferredHeight = -1f;
            layout.flexibleHeight = 0f;
        }
    }
}

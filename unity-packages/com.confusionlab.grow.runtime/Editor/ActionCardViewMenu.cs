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
        private static readonly Color InkColor = new Color(0.09f, 0.19f, 0.29f, 1f);
        private static readonly Color InkSoftColor = new Color(0.32f, 0.38f, 0.45f, 1f);
        private static readonly Color DoneButtonColor = new Color(0.8980392f, 0.6117647f, 0f, 1f);
        private static readonly Vector2 ActionCardSize = new Vector2(ActionCardView.DefaultWidth, ActionCardView.DefaultHeight);
        private static readonly Vector2 ActionButtonSize = new Vector2(ActionCardView.DefaultButtonWidth, ActionCardView.DefaultButtonHeight);

        private const string CardPrefabPath = "Assets/UI/Prefabs/Cards/ui_card_default.prefab";
        private const string ButtonPrefabPath = "Assets/UI/Prefabs/Buttons/ui_button_default.prefab";
        private const string ActionCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_action_card_default.prefab";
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
            var root = CreateActionCardObject("ui_action_card_default");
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
            if (cardPrefab == null)
            {
                throw new FileNotFoundException("Action card prefab requires ui_card_default.prefab.", CardPrefabPath);
            }

            if (buttonPrefab == null)
            {
                throw new FileNotFoundException("Action card prefab requires ui_button_default.prefab.", ButtonPrefabPath);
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
            cardView.SetContentPadding(new Vector4(40f, 40f, 40f, 40f));

            var content = cardView.ContentRoot;
            RemoveComponentIfPresent<VerticalLayoutGroup>(content.gameObject);
            RemoveComponentIfPresent<HorizontalLayoutGroup>(content.gameObject);
            RemoveComponentIfPresent<ContentSizeFitter>(content.gameObject);

            ClearChildren(content);
            var contentLayout = content.gameObject.AddComponent<VerticalLayoutGroup>();
            contentLayout.spacing = 8f;
            contentLayout.childAlignment = TextAnchor.UpperLeft;
            contentLayout.childControlWidth = true;
            contentLayout.childControlHeight = false;
            contentLayout.childForceExpandWidth = true;
            contentLayout.childForceExpandHeight = false;

            var title = CreateText(content, "Title", "Eat Avocado", 124, FontStyle.Bold, InkColor, TextAnchor.UpperLeft);
            title.lineSpacing = 116f / 124f;
            SetLayoutHeight(title.rectTransform, 124f, 124f);

            var points = CreateText(content, "Points", "+3 Food Points", 52, FontStyle.Normal, InkSoftColor, TextAnchor.UpperLeft);
            points.lineSpacing = 56f / 52f;
            SetLayoutHeight(points.rectTransform, 56f, 56f);

            var buttonRow = CreateLayoutContainer(content, ButtonRowNodeName);
            var buttonRowLayoutElement = buttonRow.gameObject.AddComponent<LayoutElement>();
            buttonRowLayoutElement.flexibleHeight = 1f;
            buttonRowLayoutElement.minHeight = ActionButtonSize.y;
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
            buttonView.SetBackgroundColor(DoneButtonColor);
            buttonView.SetLabelColor(Color.white);
            buttonView.SetLabel("Done");
            buttonView.SetLabelFont(UiFontProvider.GetRoundedUiFont());
            buttonView.SetLabelStyle(64, FontStyle.Bold, TextAnchor.MiddleCenter);

            var buttonRect = buttonObject.GetComponent<RectTransform>();
            buttonRect.sizeDelta = ActionButtonSize;
            var buttonLayoutElement = buttonObject.GetComponent<LayoutElement>();
            if (buttonLayoutElement == null)
            {
                buttonLayoutElement = buttonObject.AddComponent<LayoutElement>();
            }

            buttonLayoutElement.minWidth = ActionButtonSize.x;
            buttonLayoutElement.preferredWidth = ActionButtonSize.x;
            buttonLayoutElement.minHeight = ActionButtonSize.y;
            buttonLayoutElement.preferredHeight = ActionButtonSize.y;
            buttonLayoutElement.flexibleWidth = 0f;
            buttonLayoutElement.flexibleHeight = 0f;

            var actionCardView = root.GetComponent<ActionCardView>();
            if (actionCardView == null)
            {
                actionCardView = root.AddComponent<ActionCardView>();
            }

            actionCardView.SetUiFont(UiFontProvider.GetRoundedUiFont());
            actionCardView.SetContent("Eat Avocado", "+3 Food Points");
            actionCardView.SetButtonVisuals("Done", DoneButtonColor, Color.white, true);
            return root;
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle fontStyle, Color color, TextAnchor alignment)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Text));
            textObject.transform.SetParent(parent, false);

            var text = textObject.GetComponent<Text>();
            text.font = UiFontProvider.GetRoundedUiFont();
            text.text = value;
            text.fontSize = fontSize;
            text.fontStyle = fontStyle;
            text.color = color;
            text.alignment = alignment;
            text.supportRichText = false;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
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
    }
}

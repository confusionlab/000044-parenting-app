using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class CardViewMenu
    {
        private const string DefaultFrameSpritePath = "Assets/UI/Sprites/Shapes/card-shape.png";
        private const string DefaultPaperTexturePath = "Assets/UI/Sprites/Textures/paper.jpg";
        private const string DefaultCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_card_default.prefab";

        [MenuItem("GameObject/ConfusionLab/UI/Card", false, 10)]
        private static void CreateCard(MenuCommand menuCommand)
        {
            var cardObject = new GameObject("Card", typeof(RectTransform), typeof(LayoutElement), typeof(CardView));
            var rectTransform = cardObject.GetComponent<RectTransform>();
            rectTransform.sizeDelta = new Vector2(360f, 460f);

            if (menuCommand.context is GameObject parentObject)
            {
                GameObjectUtility.SetParentAndAlign(cardObject, parentObject);
            }

            Undo.RegisterCreatedObjectUndo(cardObject, "Create Card");

            var cardView = cardObject.GetComponent<CardView>();
            var frameSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DefaultFrameSpritePath);
            var paperTexture = AssetDatabase.LoadAssetAtPath<Texture>(DefaultPaperTexturePath);
            if (frameSprite != null || paperTexture != null)
            {
                cardView.SetArt(frameSprite, paperTexture);
                EditorUtility.SetDirty(cardObject);
            }

            Selection.activeGameObject = cardObject;
        }

        [MenuItem("Assets/ConfusionLab/UI/Create Default Card Prefab", false, 10)]
        public static void CreateDefaultCardPrefabMenu()
        {
            CreateOrUpdateDefaultCardPrefab();
        }

        public static void CreateOrUpdateDefaultCardPrefab()
        {
            var root = new GameObject("Card", typeof(RectTransform), typeof(LayoutElement), typeof(CardView));
            try
            {
                var rectTransform = root.GetComponent<RectTransform>();
                rectTransform.sizeDelta = new Vector2(360f, 460f);

                var layout = root.GetComponent<LayoutElement>();
                layout.minWidth = 280f;
                layout.minHeight = 220f;
                layout.preferredWidth = 360f;
                layout.preferredHeight = 460f;

                var cardView = root.GetComponent<CardView>();
                var frameSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DefaultFrameSpritePath);
                var paperTexture = AssetDatabase.LoadAssetAtPath<Texture>(DefaultPaperTexturePath);
                cardView.SetArt(frameSprite, paperTexture);
                cardView.SetBackgroundColor(Color.white);
                cardView.SetPaperTextureStyle(0.14f, new Vector2(256f, 256f));
                cardView.SetContentPadding(new Vector4(28f, 24f, 28f, 24f));

                var content = cardView.ContentRoot;
                var vertical = content.gameObject.AddComponent<VerticalLayoutGroup>();
                vertical.spacing = 12f;
                vertical.childControlWidth = true;
                vertical.childControlHeight = true;
                vertical.childForceExpandHeight = false;
                vertical.childForceExpandWidth = true;

                var title = CreateText(content, "Title", "Card Title", 34, FontStyle.Bold, new Color(0.09f, 0.19f, 0.29f, 1f));
                var subtitle = CreateText(content, "Subtitle", "+3 Food Points", 24, FontStyle.Normal, new Color(0.32f, 0.38f, 0.45f, 1f));

                var art = new GameObject("Art", typeof(RectTransform), typeof(LayoutElement));
                art.transform.SetParent(content, false);
                var artLayout = art.GetComponent<LayoutElement>();
                artLayout.preferredHeight = 180f;
                artLayout.flexibleHeight = 1f;

                var footer = new GameObject("Footer", typeof(RectTransform), typeof(HorizontalLayoutGroup));
                footer.transform.SetParent(content, false);
                var footerLayout = footer.GetComponent<HorizontalLayoutGroup>();
                footerLayout.childControlWidth = true;
                footerLayout.childControlHeight = true;
                footerLayout.childForceExpandWidth = false;
                footerLayout.childForceExpandHeight = false;
                footerLayout.spacing = 12f;

                var spacer = new GameObject("Spacer", typeof(RectTransform), typeof(LayoutElement));
                spacer.transform.SetParent(footer.transform, false);
                spacer.GetComponent<LayoutElement>().flexibleWidth = 1f;

                var button = new GameObject("ActionButton", typeof(RectTransform), typeof(Image), typeof(Button), typeof(LayoutElement));
                button.transform.SetParent(footer.transform, false);
                button.GetComponent<Image>().color = new Color(1f, 0.89f, 0.48f, 1f);
                var buttonLayout = button.GetComponent<LayoutElement>();
                buttonLayout.minWidth = 132f;
                buttonLayout.minHeight = 60f;

                var buttonLabel = CreateText(button.transform, "Label", "Done", 26, FontStyle.Bold, new Color(0.09f, 0.19f, 0.29f, 1f));
                Stretch(buttonLabel.rectTransform, 20f, 20f, 12f, 12f);

                var directory = Path.GetDirectoryName(DefaultCardPrefabPath);
                if (!string.IsNullOrWhiteSpace(directory) && !AssetDatabase.IsValidFolder(directory))
                {
                    Directory.CreateDirectory(directory);
                    AssetDatabase.Refresh();
                }

                PrefabUtility.SaveAsPrefabAsset(root, DefaultCardPrefabPath);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle fontStyle, Color color)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(parent, false);

            var text = textObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.text = value;
            text.fontSize = fontSize;
            text.fontStyle = fontStyle;
            text.color = color;
            text.alignment = TextAnchor.UpperLeft;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            return text;
        }

        private static void Stretch(RectTransform rectTransform, float left, float right, float top, float bottom)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.one;
            rectTransform.pivot = new Vector2(0.5f, 0.5f);
            rectTransform.offsetMin = new Vector2(left, bottom);
            rectTransform.offsetMax = new Vector2(-right, -top);
            rectTransform.anchoredPosition = Vector2.zero;
            rectTransform.localScale = Vector3.one;
        }
    }
}

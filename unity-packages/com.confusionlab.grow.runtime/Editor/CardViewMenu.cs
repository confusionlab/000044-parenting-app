using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class CardViewMenu
    {
        private static readonly Color DefaultCardColor = new Color(0.8803f, 0.82311f, 0.6997f, 1f);

        private const string DefaultFrameSpritePath = "Assets/UI/Sprites/Shapes/card-sm.png";
        private const string DefaultPaperTexturePath = "Assets/UI/Sprites/Textures/paper.jpg";
        private const string DefaultCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_card_sm.prefab";

        [MenuItem("GameObject/ConfusionLab/UI/Card", false, 10)]
        private static void CreateCard(MenuCommand menuCommand)
        {
            var cardObject = new GameObject("Card", typeof(RectTransform), typeof(LayoutElement), typeof(CardView));
            var rectTransform = cardObject.GetComponent<RectTransform>();
            rectTransform.sizeDelta = new Vector2(ActionCardView.EditorPreviewWidth, ActionCardView.EditorPreviewHeight);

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
                cardView.ConfigureAuthoringSurface(frameSprite, paperTexture, 0.14f, new Vector2(256f, 256f));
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
                rectTransform.sizeDelta = new Vector2(ActionCardView.EditorPreviewWidth, ActionCardView.EditorPreviewHeight);

                var layout = root.GetComponent<LayoutElement>();
                layout.minWidth = ActionCardView.EditorPreviewWidth;
                layout.minHeight = ActionCardView.EditorPreviewHeight;
                layout.preferredWidth = ActionCardView.EditorPreviewWidth;
                layout.preferredHeight = ActionCardView.EditorPreviewHeight;

                var cardView = root.GetComponent<CardView>();
                var frameSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DefaultFrameSpritePath);
                var paperTexture = AssetDatabase.LoadAssetAtPath<Texture>(DefaultPaperTexturePath);
                cardView.ConfigureAuthoringSurface(frameSprite, paperTexture, 0.14f, new Vector2(256f, 256f));
                cardView.SetBackgroundColor(DefaultCardColor);
                cardView.SetContentPadding(new Vector4(16f, 16f, 16f, 16f));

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
    }
}

using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    internal static class CardViewMenu
    {
        private const string DefaultFrameSpritePath = "Assets/UI/Sprites/Shapes/card-shape.png";
        private const string DefaultPaperTexturePath = "Assets/UI/Sprites/Textures/paper.jpg";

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
    }
}

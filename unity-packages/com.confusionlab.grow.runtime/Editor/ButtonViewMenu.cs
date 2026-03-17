using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class ButtonViewMenu
    {
        private static readonly Color DefaultButtonColor = new Color(0.8867924f, 0.59096104f, 0.037646834f, 1f);

        private const string DefaultNormalSpritePath = "Assets/UI/Sprites/Shapes/button-normal.png";
        private const string DefaultPressedSpritePath = "Assets/UI/Sprites/Shapes/button-pressed.png";
        private const string DefaultPaperTexturePath = "Assets/UI/Sprites/Textures/paper.jpg";
        private const string DefaultButtonPrefabPath = "Assets/UI/Prefabs/Buttons/ui_button_default.prefab";

        [MenuItem("GameObject/ConfusionLab/UI/Button", false, 11)]
        private static void CreateButton(MenuCommand menuCommand)
        {
            var buttonObject = CreateButtonObject("Button");
            var rectTransform = buttonObject.GetComponent<RectTransform>();
            rectTransform.sizeDelta = new Vector2(288f, 112f);

            if (menuCommand.context is GameObject parentObject)
            {
                GameObjectUtility.SetParentAndAlign(buttonObject, parentObject);
            }

            Undo.RegisterCreatedObjectUndo(buttonObject, "Create Button");
            Selection.activeGameObject = buttonObject;
        }

        [MenuItem("Assets/ConfusionLab/UI/Create Default Button Prefab", false, 11)]
        public static void CreateDefaultButtonPrefabMenu()
        {
            CreateOrUpdateDefaultButtonPrefab();
        }

        public static void CreateOrUpdateDefaultButtonPrefab()
        {
            var root = CreateButtonObject("ui_button_default");
            try
            {
                var directory = Path.GetDirectoryName(DefaultButtonPrefabPath);
                if (!string.IsNullOrWhiteSpace(directory) && !AssetDatabase.IsValidFolder(directory))
                {
                    Directory.CreateDirectory(directory);
                    AssetDatabase.Refresh();
                }

                PrefabUtility.SaveAsPrefabAsset(root, DefaultButtonPrefabPath);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }

        private static GameObject CreateButtonObject(string name)
        {
            var root = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Image), typeof(Button), typeof(LayoutElement), typeof(ButtonView));
            var rectTransform = root.GetComponent<RectTransform>();
            rectTransform.sizeDelta = new Vector2(288f, 112f);

            var layout = root.GetComponent<LayoutElement>();
            layout.minWidth = 224f;
            layout.minHeight = 112f;
            layout.preferredWidth = 288f;
            layout.preferredHeight = 112f;

            var buttonView = root.GetComponent<ButtonView>();
            var normalSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DefaultNormalSpritePath);
            var pressedSprite = AssetDatabase.LoadAssetAtPath<Sprite>(DefaultPressedSpritePath);
            var paperTexture = AssetDatabase.LoadAssetAtPath<Texture>(DefaultPaperTexturePath);
            buttonView.SetArt(normalSprite, pressedSprite, paperTexture);
            buttonView.SetBackgroundColor(DefaultButtonColor);
            buttonView.SetLabelColor(Color.white);
            buttonView.SetPaperTextureStyle(0.78f, new Vector2(512f, 512f));
            buttonView.SetContentPadding(new Vector4(40f, 20f, 40f, 20f));
            buttonView.SetLabel("Done");

            var label = buttonView.LabelText;
            if (label != null)
            {
                label.fontSize = 32;
                label.fontStyle = FontStyle.Bold;
                label.alignment = TextAnchor.MiddleCenter;
            }

            return root;
        }
    }
}

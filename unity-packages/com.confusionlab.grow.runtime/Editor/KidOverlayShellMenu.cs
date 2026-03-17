using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class KidOverlayShellMenu
    {
        private static readonly Color InkColor = ParseColor("#18314A", new Color(0.09f, 0.19f, 0.29f, 1f));
        private static readonly Color InkSoftColor = ParseColor("#516173", new Color(0.32f, 0.38f, 0.45f, 1f));
        private static readonly Color PaperColor = ParseColor("#FFF7E8", new Color(1f, 0.97f, 0.91f, 1f));
        private static readonly Color PaperStrongColor = Color.white;
        private static readonly Color DangerColor = ParseColor("#C7524D", new Color(0.78f, 0.32f, 0.3f, 1f));
        private static readonly Color SunColor = ParseColor("#FFE27A", new Color(1f, 0.89f, 0.48f, 1f));
        private static readonly Color SkyColor = ParseColor("#B7EBFF", new Color(0.72f, 0.92f, 1f, 1f));
        private static readonly Color ActionsColor = ParseColor("#FFECF7", new Color(1f, 0.93f, 0.97f, 1f));
        private static readonly Color MutedButtonColor = ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f));

        private const string ButtonPrefabPath = "Assets/UI/Prefabs/Buttons/ui_button_default.prefab";
        private const string CardPrefabPath = "Assets/UI/Prefabs/Cards/ui_card_default.prefab";
        private const string ShellPrefabPath = "Assets/UI/Prefabs/Overlays/ui_kid_overlay_shell.prefab";
        private const string BootstrapScenePath = "Assets/Scenes/Bootstrap.unity";

        [MenuItem("Assets/ConfusionLab/UI/Create Default Kid Overlay Shell Prefab", false, 12)]
        public static void CreateDefaultKidOverlayShellPrefabMenu()
        {
            CreateOrUpdateDefaultKidOverlayShellPrefab();
        }

        [MenuItem("Assets/ConfusionLab/UI/Apply Kid Overlay Shell To Bootstrap", false, 13)]
        public static void ApplyKidOverlayShellToBootstrapMenu()
        {
            CreateOrUpdateBootstrapShell();
        }

        public static void CreateOrUpdateDefaultKidOverlayShellPrefab()
        {
            var shell = CreateShellObject("ui_kid_overlay_shell");
            try
            {
                var directory = Path.GetDirectoryName(ShellPrefabPath);
                if (!string.IsNullOrWhiteSpace(directory) && !AssetDatabase.IsValidFolder(directory))
                {
                    Directory.CreateDirectory(directory);
                    AssetDatabase.Refresh();
                }

                PrefabUtility.SaveAsPrefabAsset(shell, ShellPrefabPath);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
            }
            finally
            {
                Object.DestroyImmediate(shell);
            }
        }

        public static void CreateOrUpdateBootstrapShell()
        {
            CreateOrUpdateDefaultKidOverlayShellPrefab();
            var scene = EditorSceneManager.OpenScene(BootstrapScenePath, OpenSceneMode.Single);
            var overlay = Object.FindFirstObjectByType<KidOverlayUi>();
            if (overlay == null)
            {
                throw new FileNotFoundException("Bootstrap scene does not contain KidOverlayUi.", BootstrapScenePath);
            }

            AttachShellInstance(overlay.transform);
            EditorSceneManager.SaveScene(scene, BootstrapScenePath);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
        }

        private static KidOverlayShellView AttachShellInstance(Transform parent)
        {
            var shellPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ShellPrefabPath);
            if (shellPrefab == null)
            {
                throw new FileNotFoundException("Kid overlay shell prefab is missing.", ShellPrefabPath);
            }

            var existing = parent.GetComponentInChildren<KidOverlayShellView>(true);
            if (existing != null)
            {
                Object.DestroyImmediate(existing.gameObject);
            }

            var shellObject = (GameObject)PrefabUtility.InstantiatePrefab(shellPrefab, parent);
            shellObject.name = "KidUiShell";
            shellObject.transform.SetAsFirstSibling();
            var shellView = shellObject.GetComponent<KidOverlayShellView>();
            shellView.ResolveReferences();
            EditorUtility.SetDirty(shellObject);
            EditorUtility.SetDirty(shellView);
            return shellView;
        }

        private static GameObject CreateShellObject(string name)
        {
            var buttonPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ButtonPrefabPath);
            var cardPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(CardPrefabPath);
            if (buttonPrefab == null)
            {
                throw new FileNotFoundException("Kid overlay shell requires ui_button_default.prefab.", ButtonPrefabPath);
            }

            if (cardPrefab == null)
            {
                throw new FileNotFoundException("Kid overlay shell requires ui_card_default.prefab.", CardPrefabPath);
            }

            var root = new GameObject(name, typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster), typeof(KidOverlayShellView));
            var canvas = root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 100;

            var scaler = root.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1366f, 1024f);
            scaler.matchWidthOrHeight = 0.5f;

            var rootRect = root.GetComponent<RectTransform>();
            Stretch(rootRect);

            var floatingButtons = CreateUiObject("FloatingButtons", root.transform);
            Stretch(floatingButtons);

            var mapButton = CreateFloatingButton(floatingButtons, "MapButton", "Map", SkyColor);
            AnchorBottomLeft(mapButton.GetComponent<RectTransform>(), 48f, 48f);

            var menuButton = CreateFloatingButton(floatingButtons, "MenuButton", "Menu", SunColor);
            AnchorBottomRight(menuButton.GetComponent<RectTransform>(), 48f, 48f);

            var menuOverlay = CreateUiObject("MenuOverlay", root.transform);
            Stretch(menuOverlay);
            menuOverlay.gameObject.SetActive(false);
            CreateBackdrop(menuOverlay, "MenuBackdrop");

            var menuPanel = CreateUiObject("MenuPanel", menuOverlay);
            Stretch(menuPanel);
            var menuPanelImage = menuPanel.gameObject.AddComponent<Image>();
            menuPanelImage.color = ActionsColor;

            var panelTitle = CreateText(menuPanel, "PanelTitle", "Actions", 54, FontStyle.Bold, InkColor, TextAnchor.MiddleLeft);
            StretchTop(panelTitle.rectTransform, 40f, 292f, 34f, 92f);

            var menuCloseButton = CreatePillButton(buttonPrefab, menuPanel, "MenuCloseButton", "Close", InkColor, PaperStrongColor, new Vector2(224f, 112f));
            AnchorTopRight(menuCloseButton.GetComponent<RectTransform>(), 36f, 34f);

            var inlineError = CreateText(menuPanel, "InlineError", string.Empty, 22, FontStyle.Bold, DangerColor, TextAnchor.MiddleLeft);
            StretchTop(inlineError.rectTransform, 40f, 40f, 140f, 56f);

            var menuContent = CreateUiObject("MenuContent", menuPanel);
            Stretch(menuContent, 32f, 32f, 214f, 156f);
            var menuLayout = menuContent.gameObject.AddComponent<VerticalLayoutGroup>();
            menuLayout.padding = new RectOffset(8, 8, 8, 48);
            menuLayout.spacing = 20;
            menuLayout.childControlHeight = true;
            menuLayout.childControlWidth = true;
            menuLayout.childForceExpandHeight = false;
            menuLayout.childForceExpandWidth = true;
            menuContent.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var tabBar = CreateUiObject("TabBar", menuPanel);
            StretchBottom(tabBar, 0f, 0f, 0f, 156f);
            var tabLayout = tabBar.gameObject.AddComponent<HorizontalLayoutGroup>();
            tabLayout.padding = new RectOffset(24, 24, 18, 24);
            tabLayout.spacing = 16;
            tabLayout.childControlHeight = true;
            tabLayout.childControlWidth = true;
            tabLayout.childForceExpandHeight = true;
            tabLayout.childForceExpandWidth = true;

            CreatePillButton(buttonPrefab, tabBar, "ActionsTabButton", "Actions", ParseColor("#FF9FC8", new Color(1f, 0.62f, 0.78f, 1f)), InkColor, null);
            CreatePillButton(buttonPrefab, tabBar, "PointsTabButton", "Points", ParseColor("#EAD5E0", new Color(0.92f, 0.84f, 0.88f, 1f)), InkSoftColor, null);
            CreatePillButton(buttonPrefab, tabBar, "QuestsTabButton", "Quests", ParseColor("#EAD5E0", new Color(0.92f, 0.84f, 0.88f, 1f)), InkSoftColor, null);
            CreatePillButton(buttonPrefab, tabBar, "TicketsTabButton", "Tickets", ParseColor("#EAD5E0", new Color(0.92f, 0.84f, 0.88f, 1f)), InkSoftColor, null);

            var mapOverlay = CreateUiObject("MapOverlay", root.transform);
            Stretch(mapOverlay);
            mapOverlay.gameObject.SetActive(false);
            CreateBackdrop(mapOverlay, "MapBackdrop");

            var mapPanel = CreateUiObject("MapPanel", mapOverlay);
            Stretch(mapPanel);
            var mapPanelImage = mapPanel.gameObject.AddComponent<Image>();
            mapPanelImage.color = PaperColor;

            var mapTitle = CreateText(mapPanel, "MapTitle", "Map", 54, FontStyle.Bold, InkColor, TextAnchor.MiddleLeft);
            StretchTop(mapTitle.rectTransform, 40f, 292f, 34f, 92f);

            var mapCloseButton = CreatePillButton(buttonPrefab, mapPanel, "MapCloseButton", "Close", InkColor, PaperStrongColor, new Vector2(224f, 112f));
            AnchorTopRight(mapCloseButton.GetComponent<RectTransform>(), 36f, 34f);

            var mapContent = CreateUiObject("MapContent", mapPanel);
            Stretch(mapContent, 32f, 32f, 158f, 32f);
            var mapLayout = mapContent.gameObject.AddComponent<VerticalLayoutGroup>();
            mapLayout.padding = new RectOffset(8, 8, 8, 48);
            mapLayout.spacing = 18;
            mapLayout.childControlHeight = true;
            mapLayout.childControlWidth = true;
            mapLayout.childForceExpandHeight = false;
            mapLayout.childForceExpandWidth = true;
            mapContent.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var requestConfirm = CreateUiObject("RequestConfirmation", root.transform);
            Stretch(requestConfirm);
            requestConfirm.gameObject.SetActive(false);
            CreateBackdrop(requestConfirm, "RequestConfirmBackdrop");

            var confirmCardInstance = (GameObject)PrefabUtility.InstantiatePrefab(cardPrefab, requestConfirm);
            confirmCardInstance.name = "ConfirmCard";
            var confirmCardRect = confirmCardInstance.GetComponent<RectTransform>();
            confirmCardRect.anchorMin = new Vector2(0.5f, 0.5f);
            confirmCardRect.anchorMax = new Vector2(0.5f, 0.5f);
            confirmCardRect.pivot = new Vector2(0.5f, 0.5f);
            confirmCardRect.sizeDelta = new Vector2(640f, 360f);
            confirmCardRect.anchoredPosition = Vector2.zero;
            var confirmCardView = confirmCardInstance.GetComponent<CardView>();
            confirmCardView.SetBackgroundColor(PaperColor);
            confirmCardView.SetContentPadding(new Vector4(36f, 36f, 36f, 36f));

            var confirmContent = confirmCardView.ContentRoot;
            var prompt = CreateText(confirmContent, "ConfirmPrompt", "Did you do it?", 42, FontStyle.Bold, InkColor, TextAnchor.MiddleCenter);
            StretchTop(prompt.rectTransform, 36f, 36f, 36f, 140f);

            var error = CreateText(confirmContent, "ConfirmError", string.Empty, 22, FontStyle.Bold, DangerColor, TextAnchor.UpperCenter);
            StretchTop(error.rectTransform, 40f, 40f, 164f, 70f);

            var confirmButtons = CreateUiObject("ConfirmButtons", confirmContent);
            StretchBottom(confirmButtons, 40f, 40f, 44f, 128f);
            var confirmButtonsLayout = confirmButtons.gameObject.AddComponent<HorizontalLayoutGroup>();
            confirmButtonsLayout.spacing = 18;
            confirmButtonsLayout.childControlHeight = true;
            confirmButtonsLayout.childControlWidth = true;
            confirmButtonsLayout.childForceExpandHeight = true;
            confirmButtonsLayout.childForceExpandWidth = true;

            CreatePillButton(buttonPrefab, confirmButtons, "ConfirmNoButton", "No", MutedButtonColor, InkColor, null);
            var confirmYesButton = CreatePillButton(buttonPrefab, confirmButtons, "ConfirmYesButton", "Yes", SunColor, InkColor, null);
            var confirmYesLabel = confirmYesButton.GetComponentInChildren<Text>(true);
            if (confirmYesLabel != null)
            {
                confirmYesLabel.name = "ConfirmYesLabel";
            }

            var shellView = root.GetComponent<KidOverlayShellView>();
            shellView.ResolveReferences();
            EditorUtility.SetDirty(root);
            EditorUtility.SetDirty(shellView);
            return root;
        }

        private static Button CreateFloatingButton(Transform parent, string name, string label, Color backgroundColor)
        {
            var buttonRoot = CreateUiObject(name, parent);
            var rect = buttonRoot.GetComponent<RectTransform>();
            rect.sizeDelta = new Vector2(112f, 112f);
            var image = buttonRoot.gameObject.AddComponent<Image>();
            image.color = backgroundColor;
            var button = buttonRoot.gameObject.AddComponent<Button>();
            button.targetGraphic = image;

            var labelText = CreateText(buttonRoot, "Label", label, 28, FontStyle.Bold, InkColor, TextAnchor.MiddleCenter);
            Stretch(labelText.rectTransform, 14f, 14f, 14f, 14f);
            return button;
        }

        private static Button CreatePillButton(GameObject buttonPrefab, Transform parent, string name, string label, Color backgroundColor, Color labelColor, Vector2? size)
        {
            var buttonObject = (GameObject)PrefabUtility.InstantiatePrefab(buttonPrefab, parent);
            buttonObject.name = name;
            var buttonView = buttonObject.GetComponent<ButtonView>();
            buttonView.SetBackgroundColor(backgroundColor);
            buttonView.SetLabelColor(labelColor);
            buttonView.SetLabel(label);
            buttonView.SetLabelFont(UiFontProvider.GetRoundedUiFont());
            buttonView.SetLabelStyle(32, FontStyle.Bold, TextAnchor.MiddleCenter);

            if (size.HasValue)
            {
                var rect = buttonObject.GetComponent<RectTransform>();
                rect.sizeDelta = size.Value;
                var layout = buttonObject.GetComponent<LayoutElement>();
                if (layout != null)
                {
                    layout.minWidth = size.Value.x;
                    layout.preferredWidth = size.Value.x;
                    layout.minHeight = size.Value.y;
                    layout.preferredHeight = size.Value.y;
                    layout.flexibleWidth = 0f;
                    layout.flexibleHeight = 0f;
                }
            }

            return buttonView.ButtonComponent;
        }

        private static Button CreateBackdrop(Transform parent, string name)
        {
            var backdrop = CreateUiObject(name, parent);
            Stretch(backdrop);
            var image = backdrop.gameObject.AddComponent<Image>();
            image.color = new Color(0.06f, 0.11f, 0.16f, 0.36f);
            var button = backdrop.gameObject.AddComponent<Button>();
            button.targetGraphic = image;
            return button;
        }

        private static Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle style, Color color, TextAnchor alignment)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Text));
            textObject.transform.SetParent(parent, false);
            var text = textObject.GetComponent<Text>();
            text.font = UiFontProvider.GetRoundedUiFont();
            text.text = value;
            text.fontSize = fontSize;
            text.fontStyle = style;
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

        private static void AnchorBottomLeft(RectTransform rectTransform, float left, float bottom)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.zero;
            rectTransform.pivot = Vector2.zero;
            rectTransform.anchoredPosition = new Vector2(left, bottom);
        }

        private static void AnchorBottomRight(RectTransform rectTransform, float right, float bottom)
        {
            rectTransform.anchorMin = new Vector2(1f, 0f);
            rectTransform.anchorMax = new Vector2(1f, 0f);
            rectTransform.pivot = new Vector2(1f, 0f);
            rectTransform.anchoredPosition = new Vector2(-right, bottom);
        }

        private static void AnchorTopRight(RectTransform rectTransform, float right, float top)
        {
            rectTransform.anchorMin = new Vector2(1f, 1f);
            rectTransform.anchorMax = new Vector2(1f, 1f);
            rectTransform.pivot = new Vector2(1f, 1f);
            rectTransform.anchoredPosition = new Vector2(-right, -top);
        }

        private static Color ParseColor(string html, Color fallback)
        {
            return ColorUtility.TryParseHtmlString(html, out var color) ? color : fallback;
        }
    }
}

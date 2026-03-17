using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    public sealed class KidOverlayShellView : MonoBehaviour
    {
        [Header("Canvas")]
        [SerializeField] private Canvas canvas;
        [SerializeField] private RectTransform canvasRect;
        [SerializeField] private GameObject floatingButtonsRoot;
        [SerializeField] private Button mapButton;
        [SerializeField] private Button menuButton;

        [Header("Menu")]
        [SerializeField] private GameObject menuOverlayRoot;
        [SerializeField] private Button menuBackdropButton;
        [SerializeField] private Image menuPanelImage;
        [SerializeField] private Text panelTitleText;
        [SerializeField] private Text inlineErrorText;
        [SerializeField] private RectTransform menuContentRoot;
        [SerializeField] private Button menuCloseButton;
        [SerializeField] private Button actionsTabButton;
        [SerializeField] private Button pointsTabButton;
        [SerializeField] private Button questsTabButton;
        [SerializeField] private Button ticketsTabButton;

        [Header("Map")]
        [SerializeField] private GameObject mapOverlayRoot;
        [SerializeField] private Button mapBackdropButton;
        [SerializeField] private Image mapPanelImage;
        [SerializeField] private Text worldStatusText;
        [SerializeField] private RectTransform mapContentRoot;
        [SerializeField] private Button mapCloseButton;

        [Header("Confirmation")]
        [SerializeField] private GameObject requestConfirmRoot;
        [SerializeField] private Button requestConfirmBackdropButton;
        [SerializeField] private Text requestConfirmPromptText;
        [SerializeField] private Text requestConfirmErrorText;
        [SerializeField] private Button requestConfirmNoButton;
        [SerializeField] private Button requestConfirmYesButton;
        [SerializeField] private Text requestConfirmPrimaryLabel;

        public Canvas Canvas => canvas;
        public RectTransform CanvasRect => canvasRect;
        public GameObject FloatingButtonsRoot => floatingButtonsRoot;
        public Button MapButton => mapButton;
        public Button MenuButton => menuButton;
        public GameObject MenuOverlayRoot => menuOverlayRoot;
        public Button MenuBackdropButton => menuBackdropButton;
        public Image MenuPanelImage => menuPanelImage;
        public Text PanelTitleText => panelTitleText;
        public Text InlineErrorText => inlineErrorText;
        public RectTransform MenuContentRoot => menuContentRoot;
        public Button MenuCloseButton => menuCloseButton;
        public Button ActionsTabButton => actionsTabButton;
        public Button PointsTabButton => pointsTabButton;
        public Button QuestsTabButton => questsTabButton;
        public Button TicketsTabButton => ticketsTabButton;
        public GameObject MapOverlayRoot => mapOverlayRoot;
        public Button MapBackdropButton => mapBackdropButton;
        public Image MapPanelImage => mapPanelImage;
        public Text WorldStatusText => worldStatusText;
        public RectTransform MapContentRoot => mapContentRoot;
        public Button MapCloseButton => mapCloseButton;
        public GameObject RequestConfirmRoot => requestConfirmRoot;
        public Button RequestConfirmBackdropButton => requestConfirmBackdropButton;
        public Text RequestConfirmPromptText => requestConfirmPromptText;
        public Text RequestConfirmErrorText => requestConfirmErrorText;
        public Button RequestConfirmNoButton => requestConfirmNoButton;
        public Button RequestConfirmYesButton => requestConfirmYesButton;
        public Text RequestConfirmPrimaryLabel => requestConfirmPrimaryLabel;

        private void Reset()
        {
            ResolveReferences();
            ApplyFonts();
        }

        private void OnEnable()
        {
            ResolveReferences();
            ApplyFonts();
        }

        private void OnValidate()
        {
            ResolveReferences();
            ApplyFonts();
        }

        public void ResolveReferences()
        {
            if (canvas == null)
            {
                canvas = GetComponent<Canvas>();
            }

            if (canvasRect == null)
            {
                canvasRect = transform as RectTransform;
            }

            floatingButtonsRoot = floatingButtonsRoot != null ? floatingButtonsRoot : FindDescendantGameObject("FloatingButtons");
            mapButton = mapButton != null ? mapButton : FindDescendantComponent<Button>("MapButton");
            menuButton = menuButton != null ? menuButton : FindDescendantComponent<Button>("MenuButton");

            menuOverlayRoot = menuOverlayRoot != null ? menuOverlayRoot : FindDescendantGameObject("MenuOverlay");
            menuBackdropButton = menuBackdropButton != null ? menuBackdropButton : FindDescendantComponent<Button>("MenuBackdrop");
            menuPanelImage = menuPanelImage != null ? menuPanelImage : FindDescendantComponent<Image>("MenuPanel");
            panelTitleText = panelTitleText != null ? panelTitleText : FindDescendantComponent<Text>("PanelTitle");
            inlineErrorText = inlineErrorText != null ? inlineErrorText : FindDescendantComponent<Text>("InlineError");
            menuContentRoot = menuContentRoot != null ? menuContentRoot : FindDescendantRect("MenuContent");
            menuCloseButton = menuCloseButton != null ? menuCloseButton : FindDescendantComponent<Button>("MenuCloseButton");
            actionsTabButton = actionsTabButton != null ? actionsTabButton : FindDescendantComponent<Button>("ActionsTabButton");
            pointsTabButton = pointsTabButton != null ? pointsTabButton : FindDescendantComponent<Button>("PointsTabButton");
            questsTabButton = questsTabButton != null ? questsTabButton : FindDescendantComponent<Button>("QuestsTabButton");
            ticketsTabButton = ticketsTabButton != null ? ticketsTabButton : FindDescendantComponent<Button>("TicketsTabButton");

            mapOverlayRoot = mapOverlayRoot != null ? mapOverlayRoot : FindDescendantGameObject("MapOverlay");
            mapBackdropButton = mapBackdropButton != null ? mapBackdropButton : FindDescendantComponent<Button>("MapBackdrop");
            mapPanelImage = mapPanelImage != null ? mapPanelImage : FindDescendantComponent<Image>("MapPanel");
            worldStatusText = worldStatusText != null ? worldStatusText : FindDescendantComponent<Text>("MapTitle");
            mapContentRoot = mapContentRoot != null ? mapContentRoot : FindDescendantRect("MapContent");
            mapCloseButton = mapCloseButton != null ? mapCloseButton : FindDescendantComponent<Button>("MapCloseButton");

            requestConfirmRoot = requestConfirmRoot != null ? requestConfirmRoot : FindDescendantGameObject("RequestConfirmation");
            requestConfirmBackdropButton = requestConfirmBackdropButton != null ? requestConfirmBackdropButton : FindDescendantComponent<Button>("RequestConfirmBackdrop");
            requestConfirmPromptText = requestConfirmPromptText != null ? requestConfirmPromptText : FindDescendantComponent<Text>("ConfirmPrompt");
            requestConfirmErrorText = requestConfirmErrorText != null ? requestConfirmErrorText : FindDescendantComponent<Text>("ConfirmError");
            requestConfirmNoButton = requestConfirmNoButton != null ? requestConfirmNoButton : FindDescendantComponent<Button>("ConfirmNoButton");
            requestConfirmYesButton = requestConfirmYesButton != null ? requestConfirmYesButton : FindDescendantComponent<Button>("ConfirmYesButton");
            requestConfirmPrimaryLabel = requestConfirmPrimaryLabel != null ? requestConfirmPrimaryLabel : FindDescendantComponent<Text>("ConfirmYesLabel");
        }

        private void ApplyFonts()
        {
            var font = UiFontProvider.GetRoundedUiFont();
            if (font == null)
            {
                return;
            }

            var texts = GetComponentsInChildren<Text>(true);
            for (var index = 0; index < texts.Length; index += 1)
            {
                var target = texts[index];
                if (target == null)
                {
                    continue;
                }

                UiFontProvider.ApplyFont(target, target.fontStyle);
            }
        }

        private RectTransform FindDescendantRect(string name)
        {
            var child = FindDescendant(transform, name);
            return child as RectTransform;
        }

        private GameObject FindDescendantGameObject(string name)
        {
            var child = FindDescendant(transform, name);
            return child != null ? child.gameObject : null;
        }

        private T FindDescendantComponent<T>(string name) where T : Component
        {
            var child = FindDescendant(transform, name);
            return child != null ? child.GetComponent<T>() : null;
        }

        private static Transform FindDescendant(Transform root, string childName)
        {
            if (root == null)
            {
                return null;
            }

            for (var index = 0; index < root.childCount; index += 1)
            {
                var child = root.GetChild(index);
                if (string.Equals(child.name, childName, System.StringComparison.Ordinal))
                {
                    return child;
                }

                var nested = FindDescendant(child, childName);
                if (nested != null)
                {
                    return nested;
                }
            }

            return null;
        }
    }
}

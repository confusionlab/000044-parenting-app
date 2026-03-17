using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
#if UNITY_EDITOR
using UnityEditor;
#endif

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    public sealed class KidOverlayUi : MonoBehaviour
    {
        private const string CardPrefabAssetPath = "Assets/UI/Prefabs/Cards/ui_card_sm.prefab";
        private const string ButtonPrefabAssetPath = "Assets/UI/Prefabs/Buttons/ui_button_lg.prefab";
        private const string ActionCardPrefabAssetPath = "Assets/UI/Prefabs/Cards/ui_action_card_sm.prefab";

        [Serializable]
        private sealed class SceneOption
        {
            [SerializeField] private string sceneName = string.Empty;
            [SerializeField] private string displayName = string.Empty;

            public string SceneName => sceneName;
            public string DisplayName => displayName;
        }

        private enum OverlayMode
        {
            None = 0,
            Menu = 1,
            Map = 2,
        }

        private enum PanelKind
        {
            Actions = 0,
            Points = 1,
            Quests = 2,
            Tickets = 3,
        }

        private enum RequestKind
        {
            None = 0,
            Action = 1,
            Ticket = 2,
        }

        private sealed class ResolvedSceneOption
        {
            public string SceneName = string.Empty;
            public string DisplayName = string.Empty;
        }

        private sealed class PendingRequest
        {
            public RequestKind Kind;
            public string Id = string.Empty;
            public string Label = string.Empty;
        }

        private readonly struct PreviewActionItem
        {
            public PreviewActionItem(string name, string pointsLabel, bool isAllowed)
            {
                Name = name;
                PointsLabel = pointsLabel;
                IsAllowed = isAllowed;
            }

            public string Name { get; }
            public string PointsLabel { get; }
            public bool IsAllowed { get; }
        }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private BootstrapController bootstrapController;
        [SerializeField] private SceneOption[] sceneOptions = Array.Empty<SceneOption>();
        [SerializeField] private CardView cardPrefab;
        [SerializeField] private ButtonView buttonPrefab;
        [SerializeField] private ActionCardView actionCardPrefab;
        [SerializeField] private KidOverlayShellView shellView;
        [Header("Editor Preview")]
        [SerializeField] private bool previewInEditor = true;
        [SerializeField] private PanelKind previewPanel = PanelKind.Actions;

        private readonly Dictionary<PanelKind, Button> tabButtons = new Dictionary<PanelKind, Button>();

        private Font uiFont;
        private OverlayMode overlayMode = OverlayMode.None;
        private PanelKind selectedPanel = PanelKind.Points;
        private PendingRequest pendingRequest;
        private string requestErrorMessage = string.Empty;
        private bool isSubmittingRequest;
        private bool hasRenderedMenuContent;
        private PanelKind renderedMenuPanel = PanelKind.Points;
        private string renderedMenuSignature = string.Empty;

        private Canvas canvas;
        private RectTransform canvasRect;
        private RectTransform menuContentRoot;
        private RectTransform mapContentRoot;
        private Text panelTitleText;
        private Text worldStatusText;
        private Text inlineErrorText;
        private GameObject floatingButtonsRoot;
        private GameObject menuOverlayRoot;
        private GameObject mapOverlayRoot;
        private GameObject requestConfirmRoot;
        private Button requestConfirmButton;
        private Text requestConfirmPromptText;
        private Text requestConfirmErrorText;
        private Text requestConfirmPrimaryLabel;

        private static readonly Color InkColor = ParseColor("#18314A", new Color(0.09f, 0.19f, 0.29f, 1f));
        private static readonly Color InkSoftColor = ParseColor("#516173", new Color(0.32f, 0.38f, 0.45f, 1f));
        private static readonly Color CardBaseColor = ParseColor("#E0D2B2", new Color(0.8803f, 0.82311f, 0.6997f, 1f));
        private static readonly Color PaperColor = ParseColor("#FFF7E8", new Color(1f, 0.97f, 0.91f, 1f));
        private static readonly Color PaperStrongColor = Color.white;
        private static readonly Color LineColor = ParseColor("#E6DCC7", new Color(0.9f, 0.86f, 0.78f, 1f));
        private static readonly Color DangerColor = ParseColor("#C7524D", new Color(0.78f, 0.32f, 0.3f, 1f));
        private static readonly Color SunColor = ParseColor("#FFE27A", new Color(1f, 0.89f, 0.48f, 1f));
        private static readonly Color DoneButtonColor = ParseColor("#E59C00", new Color(0.8980392f, 0.6117647f, 0f, 1f));
        private static readonly Color SkyColor = ParseColor("#B7EBFF", new Color(0.72f, 0.92f, 1f, 1f));
        private static readonly Color ActionsColor = ParseColor("#FFECF7", new Color(1f, 0.93f, 0.97f, 1f));
        private static readonly Color PointsColor = ParseColor("#E8F6FF", new Color(0.91f, 0.96f, 1f, 1f));
        private static readonly Color QuestsColor = ParseColor("#E2F8D8", new Color(0.89f, 0.97f, 0.85f, 1f));
        private static readonly Color TicketsColor = ParseColor("#EFE1FF", new Color(0.94f, 0.88f, 1f, 1f));
        private static readonly PreviewActionItem[] PreviewActions =
        {
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
            new PreviewActionItem("Eat Avocado", "+3 Food Points", true),
        };

        private void Awake()
        {
            EnsurePrefabReferences();
            if (Application.isPlaying)
            {
                DontDestroyOnLoad(gameObject);
            }
        }

        private void OnEnable()
        {
            EnsurePrefabReferences();
            if (Application.isPlaying)
            {
                AttachStores();
                SceneManager.sceneLoaded += HandleSceneLoaded;
                EnsureUi();
                Subscribe();
                RefreshUi();
                return;
            }

            RefreshEditorPreview();
        }

        private void Start()
        {
            EnsurePrefabReferences();
            if (!Application.isPlaying)
            {
                RefreshEditorPreview();
                return;
            }

            AttachStores();
            EnsureUi();
            RefreshUi();
        }

        private void OnValidate()
        {
            EnsurePrefabReferences();
            if (!Application.isPlaying)
            {
                RefreshEditorPreview();
            }
        }

        private void OnDisable()
        {
            if (!Application.isPlaying)
            {
                return;
            }

            SceneManager.sceneLoaded -= HandleSceneLoaded;
            Unsubscribe();
        }

        private void OnDestroy()
        {
            if (!Application.isPlaying)
            {
                return;
            }

            SceneManager.sceneLoaded -= HandleSceneLoaded;
            Unsubscribe();
        }

        private void AttachStores()
        {
            if (snapshotStore == null)
            {
                snapshotStore = SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();
            }

            if (bootstrapController == null)
            {
                bootstrapController = BootstrapController.Instance != null
                    ? BootstrapController.Instance
                    : FindFirstObjectByType<BootstrapController>();
            }
        }

        private void Subscribe()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
                snapshotStore.SnapshotChanged += HandleSnapshotChanged;
            }

            if (bootstrapController != null)
            {
                bootstrapController.RuntimeErrorChanged -= HandleRuntimeErrorChanged;
                bootstrapController.RuntimeErrorChanged += HandleRuntimeErrorChanged;
                bootstrapController.RequestResultReceived -= HandleRequestResultReceived;
                bootstrapController.RequestResultReceived += HandleRequestResultReceived;
            }
        }

        private void Unsubscribe()
        {
            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            if (bootstrapController != null)
            {
                bootstrapController.RuntimeErrorChanged -= HandleRuntimeErrorChanged;
                bootstrapController.RequestResultReceived -= HandleRequestResultReceived;
            }
        }

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            InputSystemSupport.EnsurePointerInputReady(ResolveSceneCamera());
            RefreshUi();
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            RefreshUi();
        }

        private void HandleRuntimeErrorChanged(string message)
        {
            RefreshInlineError();
        }

        private void HandleRequestResultReceived(BootstrapController.RequestResultPayload payload)
        {
            if (pendingRequest == null)
            {
                return;
            }

            var expectedKind = pendingRequest.Kind == RequestKind.Action ? "action" : "ticket";
            if (!string.Equals(payload.RequestKind, expectedKind, StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            isSubmittingRequest = false;
            if (payload.Success)
            {
                pendingRequest = null;
                requestErrorMessage = string.Empty;
                requestConfirmRoot.SetActive(false);
                RefreshUi();
                return;
            }

            requestErrorMessage = payload.Message ?? "Could not send that yet.";
            RefreshRequestConfirmation();
        }

        private void EnsureUi()
        {
            uiFont = LoadUiFont();
            BindShell();
            InputSystemSupport.EnsurePointerInputReady(ResolveSceneCamera());
            WireShellInteractions();
        }

        private void RefreshEditorPreview()
        {
            if (Application.isPlaying)
            {
                return;
            }

            EnsureUi();

            if (!previewInEditor)
            {
                overlayMode = OverlayMode.None;
                pendingRequest = null;
                RefreshUi();
                return;
            }

            overlayMode = OverlayMode.Menu;
            selectedPanel = previewPanel;
            pendingRequest = null;
            requestErrorMessage = string.Empty;
            isSubmittingRequest = false;
            hasRenderedMenuContent = false;
            renderedMenuSignature = string.Empty;
            RefreshUi();
        }

        private void BindShell()
        {
            if (shellView == null)
            {
                shellView = GetComponentInChildren<KidOverlayShellView>(true);
            }

            if (shellView == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires a child KidOverlayShellView in the scene hierarchy.");
            }

            shellView.ResolveReferences();

            canvas = shellView.Canvas;
            canvasRect = shellView.CanvasRect;
            floatingButtonsRoot = shellView.FloatingButtonsRoot;
            menuOverlayRoot = shellView.MenuOverlayRoot;
            mapOverlayRoot = shellView.MapOverlayRoot;
            requestConfirmRoot = shellView.RequestConfirmRoot;
            menuContentRoot = shellView.MenuContentRoot;
            mapContentRoot = shellView.MapContentRoot;
            panelTitleText = shellView.PanelTitleText;
            worldStatusText = shellView.WorldStatusText;
            inlineErrorText = shellView.InlineErrorText;
            requestConfirmPromptText = shellView.RequestConfirmPromptText;
            requestConfirmErrorText = shellView.RequestConfirmErrorText;
            requestConfirmButton = shellView.RequestConfirmYesButton;
            requestConfirmPrimaryLabel = shellView.RequestConfirmPrimaryLabel;

            if (canvas == null || canvasRect == null)
            {
                throw new MissingReferenceException("KidOverlayShellView is missing its Canvas references.");
            }

            tabButtons.Clear();
            if (shellView.ActionsTabButton != null)
            {
                tabButtons[PanelKind.Actions] = shellView.ActionsTabButton;
            }

            if (shellView.PointsTabButton != null)
            {
                tabButtons[PanelKind.Points] = shellView.PointsTabButton;
            }

            if (shellView.QuestsTabButton != null)
            {
                tabButtons[PanelKind.Quests] = shellView.QuestsTabButton;
            }

            if (shellView.TicketsTabButton != null)
            {
                tabButtons[PanelKind.Tickets] = shellView.TicketsTabButton;
            }
        }

        private void WireShellInteractions()
        {
            HookButton(shellView.MapButton, () =>
            {
                overlayMode = OverlayMode.Map;
                RefreshUi();
            });

            HookButton(shellView.MenuButton, () =>
            {
                overlayMode = OverlayMode.Menu;
                RefreshUi();
            });

            HookButton(shellView.MenuBackdropButton, CloseOverlays);
            HookButton(shellView.MapBackdropButton, CloseOverlays);
            HookButton(shellView.MenuCloseButton, CloseOverlays);
            HookButton(shellView.MapCloseButton, CloseOverlays);
            HookButton(shellView.RequestConfirmBackdropButton, DismissRequestConfirmation);
            HookButton(shellView.RequestConfirmNoButton, DismissRequestConfirmation);
            HookButton(shellView.RequestConfirmYesButton, ConfirmPendingRequest);
            HookButton(shellView.ActionsTabButton, () => SelectPanel(PanelKind.Actions));
            HookButton(shellView.PointsTabButton, () => SelectPanel(PanelKind.Points));
            HookButton(shellView.QuestsTabButton, () => SelectPanel(PanelKind.Quests));
            HookButton(shellView.TicketsTabButton, () => SelectPanel(PanelKind.Tickets));
        }

        private static void HookButton(Button button, Action onClick)
        {
            if (button == null)
            {
                return;
            }

            button.onClick.RemoveAllListeners();
            button.onClick.AddListener(() => onClick?.Invoke());
        }

        private void BuildMenuOverlay()
        {
            menuOverlayRoot = CreateFullStretchChild("MenuOverlay", canvasRect).gameObject;
            menuOverlayRoot.SetActive(false);
            CreateBackdrop(menuOverlayRoot.transform, CloseOverlays);

            var panel = CreateFullStretchChild("MenuPanel", menuOverlayRoot.transform);
            var panelImage = panel.gameObject.AddComponent<Image>();
            panelImage.color = GetPanelColor(selectedPanel);

            panelTitleText = CreateText(
                panel,
                "PanelTitle",
                "Points",
                54,
                FontStyle.Bold,
                InkColor,
                TextAnchor.MiddleLeft);
            var titleRect = panelTitleText.GetComponent<RectTransform>();
            StretchTop(titleRect, 40f, 292f, 34f, 92f);

            var closeButton = CreatePillButton(
                panel,
                "Close",
                InkColor,
                PaperStrongColor,
                CloseOverlays);
            var closeRect = closeButton.GetComponent<RectTransform>();
            closeRect.sizeDelta = new Vector2(224f, 112f);
            AnchorTopRight(closeRect, 36f, 34f);

            inlineErrorText = CreateText(
                panel,
                "InlineError",
                string.Empty,
                22,
                FontStyle.Bold,
                DangerColor,
                TextAnchor.MiddleLeft);
            var inlineErrorRect = inlineErrorText.GetComponent<RectTransform>();
            StretchTop(inlineErrorRect, 40f, 40f, 140f, 56f);

            menuContentRoot = CreateUiObject("Content", panel).GetComponent<RectTransform>();
            Stretch(menuContentRoot, 32f, 32f, 214f, 156f);
            var menuLayout = menuContentRoot.gameObject.AddComponent<VerticalLayoutGroup>();
            menuLayout.padding = new RectOffset(8, 8, 8, 48);
            menuLayout.spacing = 20;
            menuLayout.childControlHeight = true;
            menuLayout.childControlWidth = true;
            menuLayout.childForceExpandHeight = false;
            menuLayout.childForceExpandWidth = true;
            menuContentRoot.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var tabBar = CreateUiObject("TabBar", panel);
            var tabBarRect = tabBar.GetComponent<RectTransform>();
            StretchBottom(tabBarRect, 0f, 0f, 0f, 156f);
            var tabLayout = tabBar.gameObject.AddComponent<HorizontalLayoutGroup>();
            tabLayout.padding = new RectOffset(24, 24, 18, 24);
            tabLayout.spacing = 16;
            tabLayout.childControlHeight = true;
            tabLayout.childControlWidth = true;
            tabLayout.childForceExpandHeight = true;
            tabLayout.childForceExpandWidth = true;

            tabButtons[PanelKind.Actions] = CreateTabButton(tabBar, "Actions", () => SelectPanel(PanelKind.Actions));
            tabButtons[PanelKind.Points] = CreateTabButton(tabBar, "Points", () => SelectPanel(PanelKind.Points));
            tabButtons[PanelKind.Quests] = CreateTabButton(tabBar, "Quests", () => SelectPanel(PanelKind.Quests));
            tabButtons[PanelKind.Tickets] = CreateTabButton(tabBar, "Tickets", () => SelectPanel(PanelKind.Tickets));
        }

        private void BuildMapOverlay()
        {
            mapOverlayRoot = CreateFullStretchChild("MapOverlay", canvasRect).gameObject;
            mapOverlayRoot.SetActive(false);
            CreateBackdrop(mapOverlayRoot.transform, CloseOverlays);

            var panel = CreateFullStretchChild("MapPanel", mapOverlayRoot.transform);
            var panelImage = panel.gameObject.AddComponent<Image>();
            panelImage.color = PaperColor;

            worldStatusText = CreateText(
                panel,
                "MapTitle",
                "Map",
                54,
                FontStyle.Bold,
                InkColor,
                TextAnchor.MiddleLeft);
            var mapTitleRect = worldStatusText.GetComponent<RectTransform>();
            StretchTop(mapTitleRect, 40f, 292f, 34f, 92f);

            var mapCloseButton = CreatePillButton(panel, "Close", InkColor, PaperStrongColor, CloseOverlays);
            var mapCloseRect = mapCloseButton.GetComponent<RectTransform>();
            mapCloseRect.sizeDelta = new Vector2(224f, 112f);
            AnchorTopRight(mapCloseRect, 36f, 34f);

            mapContentRoot = CreateUiObject("Content", panel).GetComponent<RectTransform>();
            Stretch(mapContentRoot, 32f, 32f, 158f, 32f);
            var mapLayout = mapContentRoot.gameObject.AddComponent<VerticalLayoutGroup>();
            mapLayout.padding = new RectOffset(8, 8, 8, 48);
            mapLayout.spacing = 18;
            mapLayout.childControlHeight = true;
            mapLayout.childControlWidth = true;
            mapLayout.childForceExpandHeight = false;
            mapLayout.childForceExpandWidth = true;
            mapContentRoot.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
        }

        private void BuildRequestConfirmation()
        {
            requestConfirmRoot = CreateFullStretchChild("RequestConfirmation", canvasRect).gameObject;
            requestConfirmRoot.SetActive(false);
            CreateBackdrop(requestConfirmRoot.transform, DismissRequestConfirmation);

            var card = CreateCenteredCard(requestConfirmRoot.transform, "ConfirmCard", new Vector2(640f, 360f));
            requestConfirmPromptText = CreateText(card, "Prompt", string.Empty, 42, FontStyle.Bold, InkColor, TextAnchor.MiddleCenter);
            var promptRect = requestConfirmPromptText.GetComponent<RectTransform>();
            StretchTop(promptRect, 36f, 36f, 36f, 140f);

            requestConfirmErrorText = CreateText(card, "Error", string.Empty, 22, FontStyle.Bold, DangerColor, TextAnchor.UpperCenter);
            var errorRect = requestConfirmErrorText.GetComponent<RectTransform>();
            StretchTop(errorRect, 40f, 40f, 164f, 70f);

            var buttonRow = CreateUiObject("Buttons", card).GetComponent<RectTransform>();
            StretchBottom(buttonRow, 40f, 40f, 44f, 128f);
            var buttonLayout = buttonRow.gameObject.AddComponent<HorizontalLayoutGroup>();
            buttonLayout.spacing = 18;
            buttonLayout.childControlHeight = true;
            buttonLayout.childControlWidth = true;
            buttonLayout.childForceExpandHeight = true;
            buttonLayout.childForceExpandWidth = true;

            CreatePillButton(buttonRow, "No", ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f)), InkColor, DismissRequestConfirmation);
            requestConfirmButton = CreatePillButton(buttonRow, "Yes", SunColor, InkColor, ConfirmPendingRequest);
            requestConfirmPrimaryLabel = requestConfirmButton.GetComponentInChildren<Text>(true);
        }

        private void RefreshUi()
        {
            if (canvas == null)
            {
                return;
            }

            floatingButtonsRoot.SetActive(overlayMode == OverlayMode.None);
            menuOverlayRoot.SetActive(overlayMode == OverlayMode.Menu);
            mapOverlayRoot.SetActive(overlayMode == OverlayMode.Map);
            requestConfirmRoot.SetActive(pendingRequest != null);

            RefreshInlineError();
            RefreshMenuPanel();
            RefreshMapPanel();
            RefreshRequestConfirmation();
        }

        private void RefreshInlineError()
        {
            if (inlineErrorText == null)
            {
                return;
            }

            var message = bootstrapController != null ? bootstrapController.LastRuntimeError : string.Empty;
            inlineErrorText.text = message;
            inlineErrorText.gameObject.SetActive(!string.IsNullOrWhiteSpace(message));
        }

        private void RefreshMenuPanel()
        {
            if (menuOverlayRoot == null || panelTitleText == null || menuContentRoot == null)
            {
                return;
            }

            if (shellView != null && shellView.MenuPanelImage != null)
            {
                shellView.MenuPanelImage.color = GetPanelColor(selectedPanel);
            }
            panelTitleText.text = selectedPanel switch
            {
                PanelKind.Actions => "Actions",
                PanelKind.Points => "Points",
                PanelKind.Quests => "Quests",
                _ => "Tickets",
            };

            foreach (var entry in tabButtons)
            {
                if (entry.Value == null)
                {
                    continue;
                }

                var colors = entry.Key == selectedPanel
                    ? GetTabActiveColor(entry.Key)
                    : GetTabInactiveColor(selectedPanel);
                var image = entry.Value.GetComponent<Image>();
                if (image != null)
                {
                    image.color = colors;
                }

                var label = entry.Value.GetComponentInChildren<Text>(true);
                if (label != null)
                {
                    label.color = entry.Key == selectedPanel ? InkColor : InkSoftColor;
                }
            }

            var menuSignature = BuildMenuPanelSignature(selectedPanel);
            if (hasRenderedMenuContent &&
                renderedMenuPanel == selectedPanel &&
                string.Equals(renderedMenuSignature, menuSignature, StringComparison.Ordinal))
            {
                return;
            }

            ClearChildren(menuContentRoot);
            switch (selectedPanel)
            {
                case PanelKind.Actions:
                    BuildActionsPanel(menuContentRoot);
                    break;
                case PanelKind.Points:
                    BuildPointsPanel(menuContentRoot);
                    break;
                case PanelKind.Quests:
                    BuildQuestsPanel(menuContentRoot);
                    break;
                case PanelKind.Tickets:
                    BuildTicketsPanel(menuContentRoot);
                    break;
            }

            renderedMenuPanel = selectedPanel;
            renderedMenuSignature = menuSignature;
            hasRenderedMenuContent = true;
        }

        private void RefreshMapPanel()
        {
            if (mapContentRoot == null || worldStatusText == null)
            {
                return;
            }

            var activeScene = SceneManager.GetActiveScene();
            worldStatusText.text = string.IsNullOrWhiteSpace(activeScene.name)
                ? "Map"
                : $"{PrettySceneName(activeScene.name)} is active now.";

            ClearChildren(mapContentRoot);

            var scenes = ResolveAvailableScenes();
            if (scenes.Count == 0)
            {
                CreateEmptyState(mapContentRoot, "No worlds are ready yet.");
                return;
            }

            for (var index = 0; index < scenes.Count; index += 1)
            {
                var scene = scenes[index];
                var card = CreateCard(mapContentRoot, "SceneCard_" + index, CardBaseColor);
                CreateCardTitle(card, scene.DisplayName);
                CreateCardBody(card, activeScene.name == scene.SceneName ? "This world is active now." : "Open this world.");
                var button = CreateCardActionButton(
                    card,
                    activeScene.name == scene.SceneName ? "Active" : "Open",
                    activeScene.name == scene.SceneName ? ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f)) : SkyColor,
                    InkColor,
                    () =>
                    {
                        if (activeScene.name == scene.SceneName)
                        {
                            CloseOverlays();
                            return;
                        }

                        overlayMode = OverlayMode.None;
                        SceneManager.LoadScene(scene.SceneName, LoadSceneMode.Single);
                        RefreshUi();
                    });
                button.interactable = activeScene.name != scene.SceneName;
                if (!button.interactable)
                {
                    var graphic = button.targetGraphic as Image;
                    if (graphic != null)
                    {
                        graphic.color = ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f));
                    }
                }
            }
        }

        private void RefreshRequestConfirmation()
        {
            if (requestConfirmRoot == null)
            {
                return;
            }

            var isActive = pendingRequest != null;
            requestConfirmRoot.SetActive(isActive);
            if (!isActive)
            {
                return;
            }

            requestConfirmPromptText.text = pendingRequest.Kind == RequestKind.Action
                ? $"Did you do {pendingRequest.Label}?"
                : $"Do you want {pendingRequest.Label}?";
            requestConfirmErrorText.text = requestErrorMessage;
            requestConfirmErrorText.gameObject.SetActive(!string.IsNullOrWhiteSpace(requestErrorMessage));
            requestConfirmButton.interactable = !isSubmittingRequest;
            requestConfirmPrimaryLabel.text = isSubmittingRequest ? "Sending..." : "Yes";
        }

        private void BuildActionsPanel(RectTransform parent)
        {
            if (!Application.isPlaying && previewInEditor)
            {
                BuildPreviewActionsPanel(parent);
                return;
            }

            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null || snapshot.AvailableActions.Count == 0)
            {
                CreateEmptyState(parent, "No actions right now.");
                return;
            }

            var gridRoot = CreateActionGrid(parent);
            var grid = gridRoot.GetComponent<GridLayoutGroup>();
            var cardSize = grid != null ? grid.cellSize : ActionCardView.ComputeGridCardSize(parent.rect.width);
            var buttonSize = ActionCardView.ComputeButtonSize(cardSize.x);

            for (var index = 0; index < snapshot.AvailableActions.Count; index += 1)
            {
                var action = snapshot.AvailableActions[index];
                var actionCard = CreateActionCard(gridRoot, "ActionCard_" + action.Id, CardBaseColor);
                actionCard.ApplyTypography();
                actionCard.SetContent(action.Name, FormatPointsLabel(action.PointTypeId, action.PointsAwarded, true));
                actionCard.SetButtonVisuals(
                    action.Availability != null && action.Availability.Allowed ? "Done" : "Wait",
                    action.Availability != null && action.Availability.Allowed ? DoneButtonColor : ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f)),
                    action.Availability != null && action.Availability.Allowed ? Color.white : InkColor,
                    action.Availability != null && action.Availability.Allowed);
                actionCard.SetButtonSize(buttonSize);

                var button = actionCard.ActionButton;
                button.onClick.RemoveAllListeners();
                button.onClick.AddListener(() =>
                {
                    pendingRequest = new PendingRequest
                    {
                        Kind = RequestKind.Action,
                        Id = action.Id,
                        Label = action.Name,
                    };
                    requestErrorMessage = string.Empty;
                    isSubmittingRequest = false;
                    RefreshRequestConfirmation();
                });
                button.interactable = action.Availability != null && action.Availability.Allowed;
            }
        }

        private void BuildPreviewActionsPanel(RectTransform parent)
        {
            var cardSize = new Vector2(ActionCardView.EditorPreviewWidth, ActionCardView.EditorPreviewHeight);
            var gridRoot = CreateActionGrid(parent, cardSize);
            var buttonSize = ActionCardView.ComputeButtonSize(cardSize.x);

            for (var index = 0; index < PreviewActions.Length; index += 1)
            {
                var preview = PreviewActions[index];
                var actionCard = CreateActionCard(gridRoot, "PreviewActionCard_" + index, CardBaseColor);
                actionCard.ApplyTypography();
                actionCard.SetContent(preview.Name, preview.PointsLabel);
                actionCard.SetButtonVisuals(
                    preview.IsAllowed ? "Done" : "Wait",
                    preview.IsAllowed ? DoneButtonColor : ParseColor("#F2E6CF", new Color(0.95f, 0.9f, 0.81f, 1f)),
                    preview.IsAllowed ? Color.white : InkColor,
                    preview.IsAllowed);
                actionCard.SetButtonSize(buttonSize);
                actionCard.ActionButton.interactable = preview.IsAllowed;
            }
        }

        private void BuildPointsPanel(RectTransform parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null)
            {
                CreateEmptyState(parent, "No points yet.");
                return;
            }

            var totalCard = CreateCard(parent, "PointsTodayCard", CardBaseColor);
            CreateCardTitle(totalCard, "Points today");
            CreateCardValue(totalCard, snapshot.TodayPointsSummary != null ? snapshot.TodayPointsSummary.Total.ToString(CultureInfo.InvariantCulture) : "0");

            if (snapshot.PointTypes.Count == 0)
            {
                CreateEmptyState(parent, "No points yet.");
                return;
            }

            for (var index = 0; index < snapshot.PointTypes.Count; index += 1)
            {
                var pointType = snapshot.PointTypes[index];
                var balanceCard = CreateCard(parent, "PointCard_" + pointType.Id, CardBaseColor);
                CreateCardTitle(balanceCard, pointType.Name);
                CreateCardValue(balanceCard, snapshotStore.GetBalance(pointType.Id).ToString(CultureInfo.InvariantCulture));
            }
        }

        private void BuildQuestsPanel(RectTransform parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null)
            {
                CreateEmptyState(parent, "No quests right now.");
                return;
            }

            var hasAnyQuests =
                snapshot.ActiveQuests.Count > 0 ||
                snapshot.PlannedQuests.Count > 0 ||
                snapshot.CompletedQuests.Count > 0 ||
                snapshot.CanceledQuests.Count > 0;

            if (!hasAnyQuests)
            {
                CreateEmptyState(parent, "No quests right now.");
                return;
            }

            BuildQuestProgressSection(parent, "Active now", snapshot.ActiveQuests);
            BuildQuestBookSection(parent, "Up next", snapshot.PlannedQuests);
            BuildQuestBookSection(parent, "Finished", snapshot.CompletedQuests);
            BuildQuestBookSection(parent, "Stopped", snapshot.CanceledQuests);
        }

        private void BuildQuestProgressSection(
            RectTransform parent,
            string title,
            List<QuestProgressSnapshot> quests)
        {
            if (quests == null || quests.Count == 0)
            {
                return;
            }

            CreateSectionHeading(parent, title);
            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                var card = CreateCard(parent, "QuestCard_" + quest.QuestId, CardBaseColor);
                CreateCardTitle(card, quest.QuestName);
                CreateCardBody(card, quest.ChallengeLabel);
                CreateCardDetail(card, quest.ProgressLabel);
                if (quest.IsCompleted)
                {
                    CreateCardDetail(card, "Ready to collect");
                }
                if (!string.IsNullOrWhiteSpace(quest.UnlockName))
                {
                    CreateCardDetail(card, "Prize: " + quest.UnlockName);
                }
            }
        }

        private void BuildQuestBookSection(
            RectTransform parent,
            string title,
            List<QuestBookEntrySnapshot> quests)
        {
            if (quests == null || quests.Count == 0)
            {
                return;
            }

            CreateSectionHeading(parent, title);
            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                var cardName = title.Replace(" ", string.Empty) + "QuestCard_" + quest.QuestId;
                var card = CreateCard(parent, cardName, CardBaseColor);
                CreateCardTitle(card, quest.QuestName);
                CreateCardDetail(card, quest.ProgressLabel);

                if (!string.IsNullOrWhiteSpace(quest.UnlockName))
                {
                    CreateCardDetail(card, "Prize: " + quest.UnlockName);
                }

                if (!string.IsNullOrWhiteSpace(quest.CompletedAt))
                {
                    CreateCardBody(card, "Finished");
                    continue;
                }

                if (!string.IsNullOrWhiteSpace(quest.ActivatedAt))
                {
                    CreateCardBody(card, "Started");
                    continue;
                }

                CreateCardBody(card, "Waiting");
            }
        }

        private void BuildTicketsPanel(RectTransform parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null || snapshot.TicketCatalog.Count == 0)
            {
                CreateEmptyState(parent, "No tickets right now.");
                return;
            }

            for (var index = 0; index < snapshot.TicketCatalog.Count; index += 1)
            {
                var ticket = snapshot.TicketCatalog[index];
                var cardColor = (index % 4) switch
                {
                    0 => ParseColor("#F97316", new Color(0.98f, 0.45f, 0.09f, 1f)),
                    1 => ParseColor("#8B5CF6", new Color(0.55f, 0.36f, 0.96f, 1f)),
                    2 => ParseColor("#3B82F6", new Color(0.23f, 0.51f, 0.96f, 1f)),
                    _ => ParseColor("#EC4899", new Color(0.93f, 0.28f, 0.6f, 1f)),
                };
                var card = CreateCard(parent, "TicketCard_" + ticket.Id, cardColor);
                CreateCardTitle(card, ticket.Name, PaperStrongColor);
                CreateCardBody(card, FormatPointsLabel(ticket.PointTypeId, ticket.CostPoints, false), PaperStrongColor);

                var canRequest = ticket.Affordable && ticket.Availability != null && ticket.Availability.Allowed;
                var label = canRequest
                    ? "Ask Parent!"
                    : ticket.Affordable
                        ? "Wait"
                        : "Earn " + Mathf.Max(0, ticket.CostPoints - snapshotStore.GetBalance(ticket.PointTypeId))
                            .ToString(CultureInfo.InvariantCulture) + " " + GetPointTypeName(ticket.PointTypeId);

                var button = CreateCardActionButton(
                    card,
                    label,
                    canRequest ? PaperStrongColor : new Color(1f, 1f, 1f, 0.25f),
                    canRequest ? cardColor : PaperStrongColor,
                    () =>
                    {
                        pendingRequest = new PendingRequest
                        {
                            Kind = RequestKind.Ticket,
                            Id = ticket.Id,
                            Label = ticket.Name,
                        };
                        requestErrorMessage = string.Empty;
                        isSubmittingRequest = false;
                        RefreshRequestConfirmation();
                    });
                button.interactable = canRequest;
            }
        }

        private void ConfirmPendingRequest()
        {
            if (pendingRequest == null || bootstrapController == null || isSubmittingRequest)
            {
                return;
            }

            requestErrorMessage = string.Empty;
            isSubmittingRequest = true;
            RefreshRequestConfirmation();

            switch (pendingRequest.Kind)
            {
                case RequestKind.Action:
                    bootstrapController.RequestActionCredit(pendingRequest.Id);
                    break;
                case RequestKind.Ticket:
                    bootstrapController.RequestTicket(pendingRequest.Id);
                    break;
            }
        }

        private void DismissRequestConfirmation()
        {
            if (isSubmittingRequest)
            {
                return;
            }

            pendingRequest = null;
            requestErrorMessage = string.Empty;
            RefreshRequestConfirmation();
        }

        private void CloseOverlays()
        {
            overlayMode = OverlayMode.None;
            DismissRequestConfirmation();
            RefreshUi();
        }

        private void SelectPanel(PanelKind panel)
        {
            selectedPanel = panel;
            RefreshMenuPanel();
        }

        private List<ResolvedSceneOption> ResolveAvailableScenes()
        {
            var resolved = new List<ResolvedSceneOption>();
            for (var index = 0; index < sceneOptions.Length; index += 1)
            {
                var option = sceneOptions[index];
                if (option == null || string.IsNullOrWhiteSpace(option.SceneName))
                {
                    continue;
                }

                if (!Application.CanStreamedLevelBeLoaded(option.SceneName))
                {
                    continue;
                }

                resolved.Add(new ResolvedSceneOption
                {
                    SceneName = option.SceneName,
                    DisplayName = string.IsNullOrWhiteSpace(option.DisplayName)
                        ? PrettySceneName(option.SceneName)
                        : option.DisplayName,
                });
            }

            if (resolved.Count > 0)
            {
                return resolved;
            }

            var activeScene = SceneManager.GetActiveScene();
            if (!string.IsNullOrWhiteSpace(activeScene.name))
            {
                resolved.Add(new ResolvedSceneOption
                {
                    SceneName = activeScene.name,
                    DisplayName = PrettySceneName(activeScene.name),
                });
            }

            return resolved;
        }

        private string BuildMenuPanelSignature(PanelKind panel)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            var builder = new StringBuilder();
            builder.Append((int)panel).Append('|');

            if (snapshot == null)
            {
                builder.Append("snapshot:none");
                return builder.ToString();
            }

            switch (panel)
            {
                case PanelKind.Actions:
                    builder.Append("actions:").Append(snapshot.AvailableActions.Count);
                    for (var index = 0; index < snapshot.AvailableActions.Count; index += 1)
                    {
                        var action = snapshot.AvailableActions[index];
                        builder
                            .Append('|').Append(action.Id)
                            .Append('|').Append(action.Name)
                            .Append('|').Append(action.PointTypeId)
                            .Append('|').Append(action.PointsAwarded)
                            .Append('|').Append(action.Availability != null && action.Availability.Allowed ? '1' : '0');
                    }
                    break;
                case PanelKind.Points:
                    builder.Append("points:");
                    builder.Append(snapshot.TodayPointsSummary != null ? snapshot.TodayPointsSummary.Total : 0);
                    builder.Append('|').Append(snapshot.PointTypes.Count);
                    for (var index = 0; index < snapshot.PointTypes.Count; index += 1)
                    {
                        var pointType = snapshot.PointTypes[index];
                        builder
                            .Append('|').Append(pointType.Id)
                            .Append('|').Append(pointType.Name)
                            .Append('|').Append(snapshotStore != null ? snapshotStore.GetBalance(pointType.Id) : 0);
                    }
                    break;
                case PanelKind.Quests:
                    AppendQuestProgressSignature(builder, "active", snapshot.ActiveQuests);
                    AppendQuestBookSignature(builder, "planned", snapshot.PlannedQuests);
                    AppendQuestBookSignature(builder, "completed", snapshot.CompletedQuests);
                    AppendQuestBookSignature(builder, "canceled", snapshot.CanceledQuests);
                    break;
                case PanelKind.Tickets:
                    builder.Append("tickets:").Append(snapshot.TicketCatalog.Count);
                    for (var index = 0; index < snapshot.TicketCatalog.Count; index += 1)
                    {
                        var ticket = snapshot.TicketCatalog[index];
                        builder
                            .Append('|').Append(ticket.Id)
                            .Append('|').Append(ticket.Name)
                            .Append('|').Append(ticket.PointTypeId)
                            .Append('|').Append(ticket.CostPoints)
                            .Append('|').Append(ticket.Affordable ? '1' : '0')
                            .Append('|').Append(ticket.Availability != null && ticket.Availability.Allowed ? '1' : '0');
                    }
                    break;
            }

            return builder.ToString();
        }

        private static void AppendQuestProgressSignature(StringBuilder builder, string label, List<QuestProgressSnapshot> quests)
        {
            builder.Append('|').Append(label).Append(':').Append(quests != null ? quests.Count : 0);
            if (quests == null)
            {
                return;
            }

            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                builder
                    .Append('|').Append(quest.QuestId)
                    .Append('|').Append(quest.QuestName)
                    .Append('|').Append(quest.ChallengeLabel)
                    .Append('|').Append(quest.ProgressLabel)
                    .Append('|').Append(quest.UnlockName)
                    .Append('|').Append(quest.IsCompleted ? '1' : '0');
            }
        }

        private static void AppendQuestBookSignature(StringBuilder builder, string label, List<QuestBookEntrySnapshot> quests)
        {
            builder.Append('|').Append(label).Append(':').Append(quests != null ? quests.Count : 0);
            if (quests == null)
            {
                return;
            }

            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                builder
                    .Append('|').Append(quest.QuestId)
                    .Append('|').Append(quest.QuestName)
                    .Append('|').Append(quest.ProgressLabel)
                    .Append('|').Append(quest.UnlockName)
                    .Append('|').Append(quest.ActivatedAt)
                    .Append('|').Append(quest.CompletedAt);
            }
        }

        private string GetPointTypeName(string pointTypeId)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null)
            {
                return "points";
            }

            for (var index = 0; index < snapshot.PointTypes.Count; index += 1)
            {
                if (snapshot.PointTypes[index].Id == pointTypeId)
                {
                    return snapshot.PointTypes[index].Name;
                }
            }

            return pointTypeId;
        }

        private string FormatPointsLabel(string pointTypeId, int amount, bool showPlus)
        {
            var prefix = showPlus ? "+" : string.Empty;
            return prefix + amount.ToString(CultureInfo.InvariantCulture) + " " + GetPointTypeName(pointTypeId);
        }

        private static string PrettySceneName(string sceneName)
        {
            if (string.IsNullOrWhiteSpace(sceneName))
            {
                return "World";
            }

            return sceneName.Replace('_', ' ');
        }

        private Button CreateTabButton(Transform parent, string label, Action onClick)
        {
            var button = CreatePillButton(parent, label, GetTabInactiveColor(selectedPanel), InkSoftColor, onClick);
            var buttonView = button.GetComponent<ButtonView>();
            if (buttonView != null)
            {
                buttonView.SetSizingMode(ButtonView.SizingMode.FillWidth);
            }
            var layout = button.GetComponent<LayoutElement>();
            if (layout != null)
            {
                layout.minHeight = 112f;
                layout.preferredHeight = 112f;
            }
            return button;
        }

        private Button CreatePillButton(Transform parent, string label, Color backgroundColor, Color textColor, Action onClick)
        {
            if (buttonPrefab == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires a button prefab.");
            }

            var buttonObject = InstantiateUiPrefab(buttonPrefab.gameObject, parent);
            buttonObject.name = label.Replace(" ", string.Empty) + "Button";
            var buttonView = buttonObject.GetComponent<ButtonView>();
            if (buttonView == null)
            {
                throw new MissingComponentException("The assigned button prefab must include ButtonView.");
            }

            buttonView.SetColors(backgroundColor, textColor);
            buttonView.SetLabel(label);

            var labelText = buttonView.LabelText;
            labelText.text = label;
            labelText.fontSize = 26;
            labelText.alignment = TextAnchor.MiddleCenter;
            UiFontProvider.ApplyFont(labelText, FontStyle.Bold);

            var button = buttonView.ButtonComponent;
            button.onClick.RemoveAllListeners();
            button.onClick.AddListener(() => onClick?.Invoke());

            var layoutElement = buttonObject.GetComponent<LayoutElement>();
            layoutElement.minWidth = 224f;
            layoutElement.minHeight = 112f;
            layoutElement.preferredHeight = 112f;
            return button;
        }

        private Button CreateFloatingButton(
            Transform parent,
            string name,
            string label,
            Color backgroundColor,
            Vector2 size,
            Vector2 anchoredOffset,
            TextAnchor alignment,
            Action onClick)
        {
            var buttonObject = CreateUiObject(name, parent);
            var rect = buttonObject.GetComponent<RectTransform>();
            rect.sizeDelta = size;
            var image = buttonObject.gameObject.AddComponent<Image>();
            image.color = backgroundColor;
            var button = buttonObject.gameObject.AddComponent<Button>();
            button.targetGraphic = image;
            button.onClick.AddListener(() => onClick?.Invoke());

            var labelText = CreateText(buttonObject, "Label", label, 28, FontStyle.Bold, InkColor, alignment);
            Stretch(labelText.GetComponent<RectTransform>(), 14f, 14f, 14f, 14f);
            return button;
        }

        private RectTransform CreateCard(Transform parent, string name, Color backgroundColor)
        {
            var content = CreateCardShell(parent, name, backgroundColor, new Vector4(28f, 24f, 28f, 24f), 220f, 220f);
            var vertical = content.gameObject.GetComponent<VerticalLayoutGroup>();
            if (vertical == null)
            {
                vertical = content.gameObject.AddComponent<VerticalLayoutGroup>();
            }

            vertical.spacing = 12;
            vertical.childControlWidth = true;
            vertical.childControlHeight = true;
            vertical.childForceExpandHeight = false;
            vertical.childForceExpandWidth = true;
            return content;
        }

        private ActionCardView CreateActionCard(Transform parent, string name, Color backgroundColor)
        {
            if (actionCardPrefab == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires an action card prefab.");
            }

            var actionCardInstance = InstantiateUiPrefab(actionCardPrefab.gameObject, parent);
            actionCardInstance.name = name;
            var actionCardView = actionCardInstance.GetComponent<ActionCardView>();
            if (actionCardView == null)
            {
                throw new MissingComponentException("The assigned action card prefab must include ActionCardView.");
            }

            actionCardView.SetBackgroundColor(backgroundColor);
            actionCardView.ApplyTypography();
            return actionCardView;
        }

        private RectTransform CreateActionGrid(RectTransform parent)
        {
            return CreateActionGrid(parent, ActionCardView.ComputeGridCardSize(Mathf.Max(1f, parent.rect.width)));
        }

        private RectTransform CreateActionGrid(RectTransform parent, Vector2 cardSize)
        {
            var gridRoot = CreateUiObject("ActionGrid", parent).GetComponent<RectTransform>();
            var layoutElement = gridRoot.gameObject.AddComponent<LayoutElement>();
            layoutElement.flexibleWidth = 1f;
            layoutElement.minHeight = cardSize.y;
            layoutElement.preferredHeight = cardSize.y;

            var fitter = gridRoot.gameObject.AddComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var grid = gridRoot.gameObject.AddComponent<GridLayoutGroup>();
            grid.padding = new RectOffset(0, 0, 0, 0);
            grid.spacing = new Vector2(ActionCardView.GridGap, ActionCardView.GridGap);
            grid.cellSize = cardSize;
            grid.startAxis = GridLayoutGroup.Axis.Horizontal;
            grid.startCorner = GridLayoutGroup.Corner.UpperLeft;
            grid.childAlignment = TextAnchor.UpperLeft;
            grid.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            grid.constraintCount = ActionCardView.GridColumnCount;
            return gridRoot;
        }

        private RectTransform CreateCardShell(
            Transform parent,
            string name,
            Color backgroundColor,
            Vector4 contentPadding,
            float minHeight,
            float preferredHeight)
        {
            if (cardPrefab == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires a card prefab.");
            }

            var cardInstance = InstantiateUiPrefab(cardPrefab.gameObject, parent);
            cardInstance.name = name;
            var card = cardInstance.GetComponent<RectTransform>();
            var view = cardInstance.GetComponent<CardView>();
            if (view == null)
            {
                throw new MissingComponentException("The assigned card prefab must include CardView.");
            }

            view.SetBackgroundColor(backgroundColor);
            view.SetContentPadding(contentPadding);

            var content = view.ContentRoot;
            var layout = card.gameObject.GetComponent<LayoutElement>();
            if (layout == null)
            {
                layout = card.gameObject.AddComponent<LayoutElement>();
            }
            layout.minHeight = minHeight;
            layout.preferredHeight = preferredHeight;
            return content;
        }

        private Text CreateCardTitle(Transform parent, string value)
        {
            return CreateCardTitle(parent, value, InkColor);
        }

        private Text CreateCardTitle(Transform parent, string value, Color color)
        {
            return CreateText(parent, "Title", value, 34, FontStyle.Bold, color, TextAnchor.UpperLeft);
        }

        private Text CreateCardBody(Transform parent, string value)
        {
            return CreateCardBody(parent, value, InkSoftColor);
        }

        private Text CreateCardBody(Transform parent, string value, Color color)
        {
            return CreateText(parent, "Body", value, 24, FontStyle.Normal, color, TextAnchor.UpperLeft);
        }

        private Text CreateCardDetail(Transform parent, string value)
        {
            return CreateText(parent, "Detail", value, 22, FontStyle.Bold, InkSoftColor, TextAnchor.UpperLeft);
        }

        private Text CreateSectionHeading(Transform parent, string value)
        {
            return CreateText(parent, "SectionHeading", value, 24, FontStyle.Bold, InkSoftColor, TextAnchor.UpperLeft);
        }

        private Text CreateCardValue(Transform parent, string value)
        {
            return CreateText(parent, "Value", value, 56, FontStyle.Bold, InkColor, TextAnchor.UpperLeft);
        }

        private Button CreateCardActionButton(Transform parent, string label, Color backgroundColor, Color textColor, Action onClick)
        {
            return CreatePillButton(parent, label, backgroundColor, textColor, onClick);
        }

        private void CreateEmptyState(Transform parent, string message)
        {
            CreateText(parent, "EmptyState", message, 28, FontStyle.Bold, InkSoftColor, TextAnchor.UpperLeft);
        }

        private Text CreateText(Transform parent, string name, string value, int fontSize, FontStyle style, Color color, TextAnchor alignment)
        {
            var textObject = CreateUiObject(name, parent);
            var text = textObject.gameObject.AddComponent<Text>();
            text.text = value;
            text.fontSize = fontSize;
            text.color = color;
            text.alignment = alignment;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            UiFontProvider.ApplyFont(text, style);
            return text;
        }

        private InputField CreateInputField(Transform parent, string name, string placeholderText)
        {
            var root = CreateUiObject(name, parent);
            var image = root.gameObject.AddComponent<Image>();
            image.color = PaperStrongColor;
            var layout = root.gameObject.AddComponent<LayoutElement>();
            layout.minHeight = 72f;

            var inputField = root.gameObject.AddComponent<InputField>();
            inputField.contentType = InputField.ContentType.IntegerNumber;
            inputField.lineType = InputField.LineType.SingleLine;
            inputField.characterValidation = InputField.CharacterValidation.Integer;

            var text = CreateText(root, "Text", string.Empty, 28, FontStyle.Bold, InkColor, TextAnchor.MiddleLeft);
            var textRect = text.GetComponent<RectTransform>();
            Stretch(textRect, 20f, 20f, 12f, 12f);
            inputField.textComponent = text;

            var placeholder = CreateText(root, "Placeholder", placeholderText, 28, FontStyle.Normal, InkSoftColor, TextAnchor.MiddleLeft);
            var placeholderRect = placeholder.GetComponent<RectTransform>();
            Stretch(placeholderRect, 20f, 20f, 12f, 12f);
            placeholder.color = new Color(InkSoftColor.r, InkSoftColor.g, InkSoftColor.b, 0.7f);
            inputField.placeholder = placeholder;

            inputField.targetGraphic = image;
            return inputField;
        }

        private RectTransform CreateCenteredCard(Transform parent, string name, Vector2 size)
        {
            if (cardPrefab == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires a card prefab.");
            }

            var cardInstance = InstantiateUiPrefab(cardPrefab.gameObject, parent);
            cardInstance.name = name;
            var rect = cardInstance.GetComponent<RectTransform>();
            rect.anchorMin = new Vector2(0.5f, 0.5f);
            rect.anchorMax = new Vector2(0.5f, 0.5f);
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.sizeDelta = size;
            rect.anchoredPosition = Vector2.zero;

            var view = cardInstance.GetComponent<CardView>();
            if (view == null)
            {
                throw new MissingComponentException("The assigned card prefab must include CardView.");
            }

            view.SetBackgroundColor(PaperColor);
            view.SetContentPadding(new Vector4(36f, 36f, 36f, 36f));
            return view.ContentRoot;
        }

        private static GameObject InstantiateUiPrefab(GameObject prefab, Transform parent)
        {
#if UNITY_EDITOR
            if (!Application.isPlaying && prefab != null && PrefabUtility.IsPartOfPrefabAsset(prefab))
            {
                return (GameObject)PrefabUtility.InstantiatePrefab(prefab, parent);
            }
#endif
            return Instantiate(prefab, parent, false);
        }

        private static RectTransform CreateFullStretchChild(string name, Transform parent)
        {
            var child = CreateUiObject(name, parent);
            Stretch(child.GetComponent<RectTransform>());
            return child.GetComponent<RectTransform>();
        }

        private static Transform CreateBackdrop(Transform parent, Action onClick)
        {
            var backdrop = CreateUiObject("Backdrop", parent);
            Stretch(backdrop.GetComponent<RectTransform>());
            var image = backdrop.gameObject.AddComponent<Image>();
            image.color = new Color(0.06f, 0.11f, 0.16f, 0.36f);
            var button = backdrop.gameObject.AddComponent<Button>();
            button.targetGraphic = image;
            button.onClick.AddListener(() => onClick?.Invoke());
            return backdrop;
        }

        private static RectTransform CreateUiObject(string name, Transform parent)
        {
            var gameObject = new GameObject(name, typeof(RectTransform));
            gameObject.transform.SetParent(parent, false);
            return gameObject.GetComponent<RectTransform>();
        }

        private static void ClearChildren(Transform parent)
        {
            for (var index = parent.childCount - 1; index >= 0; index -= 1)
            {
                var child = parent.GetChild(index);
                if (Application.isPlaying)
                {
                    UnityEngine.Object.Destroy(child.gameObject);
                }
                else
                {
                    UnityEngine.Object.DestroyImmediate(child.gameObject);
                }
            }
        }

        private static void AddFlexibleSpacer(Transform parent)
        {
            var spacer = CreateUiObject("Spacer", parent);
            var layout = spacer.gameObject.AddComponent<LayoutElement>();
            layout.flexibleWidth = 1f;
        }

        private static Camera ResolveSceneCamera()
        {
            if (Camera.main != null)
            {
                return Camera.main;
            }

            return FindFirstObjectByType<Camera>();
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

        private static Font LoadUiFont()
        {
            return UiFontProvider.GetRoundedUiFont();
        }

        private void EnsurePrefabReferences()
        {
#if UNITY_EDITOR
            if (cardPrefab == null)
            {
                cardPrefab = LoadEditorAsset<CardView>(CardPrefabAssetPath);
            }

            if (buttonPrefab == null)
            {
                buttonPrefab = LoadEditorAsset<ButtonView>(ButtonPrefabAssetPath);
            }

            if (actionCardPrefab == null)
            {
                actionCardPrefab = LoadEditorAsset<ActionCardView>(ActionCardPrefabAssetPath);
            }
#endif
        }

#if UNITY_EDITOR
        private static T LoadEditorAsset<T>(string assetPath) where T : Component
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
            return prefab != null ? prefab.GetComponent<T>() : null;
        }
#endif

        private static Color ParseColor(string html, Color fallback)
        {
            return ColorUtility.TryParseHtmlString(html, out var color) ? color : fallback;
        }

        private static Color GetPanelColor(PanelKind panel)
        {
            return panel switch
            {
                PanelKind.Actions => ActionsColor,
                PanelKind.Points => PointsColor,
                PanelKind.Quests => QuestsColor,
                _ => TicketsColor,
            };
        }

        private static Color GetTabActiveColor(PanelKind panel)
        {
            return panel switch
            {
                PanelKind.Actions => ParseColor("#FF9FC8", new Color(1f, 0.62f, 0.78f, 1f)),
                PanelKind.Points => ParseColor("#8DD8FF", new Color(0.55f, 0.85f, 1f, 1f)),
                PanelKind.Quests => ParseColor("#86E06C", new Color(0.53f, 0.88f, 0.42f, 1f)),
                _ => ParseColor("#C5ADFF", new Color(0.77f, 0.68f, 1f, 1f)),
            };
        }

        private static Color GetTabInactiveColor(PanelKind activePanel)
        {
            return activePanel switch
            {
                PanelKind.Actions => ParseColor("#EAD5E0", new Color(0.92f, 0.84f, 0.88f, 1f)),
                PanelKind.Points => ParseColor("#D3E8F3", new Color(0.83f, 0.91f, 0.95f, 1f)),
                PanelKind.Quests => ParseColor("#D9E8CD", new Color(0.85f, 0.91f, 0.8f, 1f)),
                _ => ParseColor("#E2DDF3", new Color(0.89f, 0.87f, 0.95f, 1f)),
            };
        }

    }
}

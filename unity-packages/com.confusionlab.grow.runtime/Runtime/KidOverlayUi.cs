using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(UIDocument))]
    public sealed class KidOverlayUi : MonoBehaviour
    {
        private const string PanelSettingsResourcesPath = "UI/Toolkit/GrowRuntimePanelSettings";
        private const string OverlayTreeResourcesPath = "UI/Toolkit/Shell/GrowOverlayShell";
        private const string ActionCardTemplateResourcesPath = "UI/Toolkit/Cards/ActionCard";
        private const string StandardCardTemplateResourcesPath = "UI/Toolkit/Cards/StandardCard";
        private const string DemoActionImageResourcesPath = "UI/Toolkit/demo-img";
        private const string SmallCardArtResourcesPath = "UI/Toolkit/Art/card-sm";
        private const string LargeCardArtResourcesPath = "UI/Toolkit/Art/card-lg";
        private const string SmallButtonArtResourcesPath = "UI/Toolkit/Art/button-sm-normal";
        private const string SmallButtonPressedArtResourcesPath = "UI/Toolkit/Art/button-sm-pressed";
        private const string LargeButtonArtResourcesPath = "UI/Toolkit/Art/button-lg-normal";
        private const string LargeButtonPressedArtResourcesPath = "UI/Toolkit/Art/button-lg-pressed";
        private const string PaperTextureResourcesPath = "UI/Toolkit/Art/paper";
        private const string ButtonSurfacePressedClass = "is-pressed-art";
        private const string ButtonSurfaceBoundClass = "is-press-art-bound";
        private const string ClickableBoundClass = "is-click-bound";
        private const string ClickableArmedClass = "is-click-armed";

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

        private sealed class PendingRequest
        {
            public RequestKind Kind;
            public string Id = string.Empty;
            public string Label = string.Empty;
        }

        private readonly struct ResolvedSceneOption
        {
            public ResolvedSceneOption(string sceneName, string displayName)
            {
                SceneName = sceneName;
                DisplayName = displayName;
            }

            public string SceneName { get; }
            public string DisplayName { get; }
        }

        private sealed class StandardCardButtonData
        {
            public string Label = string.Empty;
            public string VariantClass = string.Empty;
            public bool Enabled = true;
            public Action OnClick;
        }

        public static KidOverlayUi Instance { get; private set; }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private BootstrapController bootstrapController;
        [SerializeField] private SceneOption[] sceneOptions = Array.Empty<SceneOption>();
        [SerializeField] private UIDocument uiDocument;

        private readonly Dictionary<PanelKind, VisualElement> tabButtons = new Dictionary<PanelKind, VisualElement>();
        private readonly List<string> dialogLines = new List<string>();

        private PanelSettings panelSettingsAsset;
        private VisualTreeAsset overlayTreeAsset;
        private VisualTreeAsset actionCardTemplate;
        private VisualTreeAsset standardCardTemplate;
        private Texture2D defaultActionImage;
        private Texture2D smallCardArt;
        private Texture2D largeCardArt;
        private Texture2D smallButtonArt;
        private Texture2D smallButtonPressedArt;
        private Texture2D largeButtonArt;
        private Texture2D largeButtonPressedArt;
        private Texture2D paperTexture;

        private OverlayMode overlayMode = OverlayMode.None;
        private PanelKind selectedPanel = PanelKind.Actions;
        private PendingRequest pendingRequest;
        private string requestErrorMessage = string.Empty;
        private bool isSubmittingRequest;
        private bool uiInitialized;

        private VisualElement root;
        private VisualElement floatingButtonsRoot;
        private VisualElement menuOverlayRoot;
        private VisualElement mapOverlayRoot;
        private VisualElement requestConfirmRoot;
        private VisualElement dialogOverlayRoot;
        private VisualElement dialogPanel;
        private ScrollView menuContentRoot;
        private ScrollView mapContentRoot;
        private Label panelTitleText;
        private Label inlineErrorText;
        private Label mapTitleText;
        private Label requestConfirmPromptText;
        private Label requestConfirmErrorText;
        private Label requestConfirmPrimaryLabel;
        private Label dialogSpeakerText;
        private Label dialogBodyText;
        private Label dialogHintText;
        private VisualElement requestConfirmButton;

        private TaskCompletionSource<bool> activeDialogCompletion;
        private int currentDialogLineIndex;
        private bool isDialogVisible;

        private static readonly string[] FontRegularClasses = { "font-regular" };
        private static readonly string[] FontBoldClasses = { "font-bold" };
        private static readonly string[] TabVariantClasses =
        {
            "tab-button--actions",
            "tab-button--points",
            "tab-button--quests",
            "tab-button--tickets",
        };
        private static readonly string[] ButtonVariantClasses =
        {
            "pill-button--ink",
            "pill-button--sun",
            "pill-button--sky",
            "pill-button--muted",
            "pill-button--done",
            "pill-button--light",
            "pill-button--ghost-light",
        };
        private static readonly string[] TicketVariantClasses =
        {
            "standard-card--ticket-0",
            "standard-card--ticket-1",
            "standard-card--ticket-2",
            "standard-card--ticket-3",
        };
        private static readonly string[] DialogToneClasses =
        {
            "tone--sunny",
            "tone--calm",
            "tone--cozy",
        };

        private void Reset()
        {
            uiDocument = GetComponent<UIDocument>();
            AttachStores();
        }

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            DontDestroyOnLoad(gameObject);
            AttachStores();
        }

        private void OnEnable()
        {
            AttachStores();
            EnsureUi();
            Subscribe();
            RefreshUi();
        }

        private void Start()
        {
            AttachStores();
            EnsureUi();
            RefreshUi();
        }

        private void Update()
        {
            if (!isDialogVisible)
            {
                return;
            }

            var keyboard = Keyboard.current;
            if (keyboard == null)
            {
                return;
            }

            if (keyboard.spaceKey.wasPressedThisFrame ||
                keyboard.enterKey.wasPressedThisFrame ||
                keyboard.numpadEnterKey.wasPressedThisFrame)
            {
                AdvanceDialog();
            }
        }

        private void OnDisable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            uiInitialized = false;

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

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }

            uiInitialized = false;
        }

        public Task ShowDialogAsync(IReadOnlyList<string> lines, string speakerName, string tone)
        {
            EnsureUi();
            if (dialogOverlayRoot == null || dialogPanel == null || dialogSpeakerText == null || dialogBodyText == null || dialogHintText == null)
            {
                Debug.LogWarning("KidOverlayUi could not show dialog because the Toolkit document is not ready.");
                return Task.CompletedTask;
            }

            if (lines == null || lines.Count == 0)
            {
                return Task.CompletedTask;
            }

            dialogLines.Clear();
            for (var index = 0; index < lines.Count; index += 1)
            {
                if (!string.IsNullOrWhiteSpace(lines[index]))
                {
                    dialogLines.Add(lines[index].Trim());
                }
            }

            if (dialogLines.Count == 0)
            {
                return Task.CompletedTask;
            }

            if (activeDialogCompletion != null && !activeDialogCompletion.Task.IsCompleted)
            {
                activeDialogCompletion.TrySetResult(false);
            }

            activeDialogCompletion = new TaskCompletionSource<bool>();
            currentDialogLineIndex = 0;
            isDialogVisible = true;

            dialogSpeakerText.text = string.IsNullOrWhiteSpace(speakerName) ? "Friend" : speakerName.Trim();
            SetSingleClass(dialogPanel, DialogToneClasses, ResolveDialogToneClass(tone));
            RefreshDialogLine();
            RefreshUi();
            return activeDialogCompletion.Task;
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
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            SceneManager.sceneLoaded += HandleSceneLoaded;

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

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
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
            if (pendingRequest == null || payload == null)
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
                RefreshUi();
                return;
            }

            requestErrorMessage = payload.Message ?? "Could not send that yet.";
            RefreshRequestConfirmation();
        }

        private void EnsureUi()
        {
            EnsureAssetsLoaded();
            uiDocument = uiDocument != null ? uiDocument : GetComponent<UIDocument>();
            if (uiDocument == null)
            {
                uiDocument = gameObject.AddComponent<UIDocument>();
            }

            if (panelSettingsAsset != null && uiDocument.panelSettings != panelSettingsAsset)
            {
                uiDocument.panelSettings = panelSettingsAsset;
            }

            uiDocument.sortingOrder = 160;
            root = uiDocument.rootVisualElement;
            if (root == null || overlayTreeAsset == null)
            {
                return;
            }

            if (uiInitialized && root.Q<VisualElement>("AppRoot") != null)
            {
                return;
            }

            root.Clear();
            overlayTreeAsset.CloneTree(root);
            QueryElements();
            WireInteractions();
            ApplyFonts(root);
            ApplySurfaceArt(root);
            uiInitialized = true;
        }

        private void EnsureAssetsLoaded()
        {
            if (panelSettingsAsset == null)
            {
                panelSettingsAsset = Resources.Load<PanelSettings>(PanelSettingsResourcesPath);
            }

            if (overlayTreeAsset == null)
            {
                overlayTreeAsset = Resources.Load<VisualTreeAsset>(OverlayTreeResourcesPath);
            }

            if (actionCardTemplate == null)
            {
                actionCardTemplate = Resources.Load<VisualTreeAsset>(ActionCardTemplateResourcesPath);
            }

            if (standardCardTemplate == null)
            {
                standardCardTemplate = Resources.Load<VisualTreeAsset>(StandardCardTemplateResourcesPath);
            }

            if (defaultActionImage == null)
            {
                defaultActionImage = Resources.Load<Texture2D>(DemoActionImageResourcesPath);
            }

            if (smallCardArt == null)
            {
                smallCardArt = Resources.Load<Texture2D>(SmallCardArtResourcesPath);
            }

            if (largeCardArt == null)
            {
                largeCardArt = Resources.Load<Texture2D>(LargeCardArtResourcesPath);
            }

            if (smallButtonArt == null)
            {
                smallButtonArt = Resources.Load<Texture2D>(SmallButtonArtResourcesPath);
            }

            if (largeButtonArt == null)
            {
                largeButtonArt = Resources.Load<Texture2D>(LargeButtonArtResourcesPath);
            }

            if (smallButtonPressedArt == null)
            {
                smallButtonPressedArt = Resources.Load<Texture2D>(SmallButtonPressedArtResourcesPath);
            }

            if (largeButtonPressedArt == null)
            {
                largeButtonPressedArt = Resources.Load<Texture2D>(LargeButtonPressedArtResourcesPath);
            }

            if (paperTexture == null)
            {
                paperTexture = Resources.Load<Texture2D>(PaperTextureResourcesPath);
            }
        }

        private void QueryElements()
        {
            floatingButtonsRoot = root.Q<VisualElement>("FloatingButtons");
            menuOverlayRoot = root.Q<VisualElement>("MenuOverlay");
            mapOverlayRoot = root.Q<VisualElement>("MapOverlay");
            requestConfirmRoot = root.Q<VisualElement>("RequestConfirmation");
            dialogOverlayRoot = root.Q<VisualElement>("DialogOverlay");
            dialogPanel = root.Q<VisualElement>("DialogPanel");

            panelTitleText = root.Q<Label>("PanelTitle");
            inlineErrorText = root.Q<Label>("InlineError");
            mapTitleText = root.Q<Label>("MapTitle");
            requestConfirmPromptText = root.Q<Label>("RequestConfirmPrompt");
            requestConfirmErrorText = root.Q<Label>("RequestConfirmError");
            requestConfirmPrimaryLabel = root.Q<Label>("RequestConfirmPrimaryLabel");
            dialogSpeakerText = root.Q<Label>("DialogSpeaker");
            dialogBodyText = root.Q<Label>("DialogBody");
            dialogHintText = root.Q<Label>("DialogHint");

            menuContentRoot = root.Q<ScrollView>("MenuContent");
            mapContentRoot = root.Q<ScrollView>("MapContent");
            requestConfirmButton = root.Q<VisualElement>("RequestConfirmYesButton");

            tabButtons.Clear();
            tabButtons[PanelKind.Actions] = root.Q<VisualElement>("ActionsTabButton");
            tabButtons[PanelKind.Points] = root.Q<VisualElement>("PointsTabButton");
            tabButtons[PanelKind.Quests] = root.Q<VisualElement>("QuestsTabButton");
            tabButtons[PanelKind.Tickets] = root.Q<VisualElement>("TicketsTabButton");
        }

        private void WireInteractions()
        {
            BindClickable(root.Q<VisualElement>("MapButton"), () =>
            {
                overlayMode = OverlayMode.Map;
                RefreshUi();
            });
            BindClickable(root.Q<VisualElement>("MenuButton"), () =>
            {
                overlayMode = OverlayMode.Menu;
                RefreshUi();
            });
            BindClickable(root.Q<VisualElement>("MenuBackdropButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("MapBackdropButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("MenuCloseButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("MapCloseButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("RequestConfirmBackdropButton"), DismissRequestConfirmation);
            BindClickable(root.Q<VisualElement>("RequestConfirmNoButton"), DismissRequestConfirmation);
            BindClickable(root.Q<VisualElement>("RequestConfirmYesButton"), ConfirmPendingRequest);
            BindClickable(root.Q<VisualElement>("DialogBackdropButton"), AdvanceDialog);

            BindClickable(tabButtons[PanelKind.Actions], () => SelectPanel(PanelKind.Actions));
            BindClickable(tabButtons[PanelKind.Points], () => SelectPanel(PanelKind.Points));
            BindClickable(tabButtons[PanelKind.Quests], () => SelectPanel(PanelKind.Quests));
            BindClickable(tabButtons[PanelKind.Tickets], () => SelectPanel(PanelKind.Tickets));

            if (dialogPanel != null)
            {
                dialogPanel.RegisterCallback<ClickEvent>(evt =>
                {
                    evt.StopPropagation();
                    AdvanceDialog();
                });
            }
        }

        private void RefreshUi()
        {
            EnsureUi();
            if (root == null)
            {
                return;
            }

            SetDisplayed(floatingButtonsRoot, overlayMode == OverlayMode.None && !isDialogVisible);
            SetDisplayed(menuOverlayRoot, overlayMode == OverlayMode.Menu);
            SetDisplayed(mapOverlayRoot, overlayMode == OverlayMode.Map);
            SetDisplayed(requestConfirmRoot, pendingRequest != null);
            SetDisplayed(dialogOverlayRoot, isDialogVisible);

            RefreshInlineError();
            RefreshMenuPanel();
            RefreshMapPanel();
            RefreshRequestConfirmation();
            ApplySurfaceArt(root);
        }

        private void RefreshInlineError()
        {
            if (inlineErrorText == null)
            {
                return;
            }

            var message = bootstrapController != null ? bootstrapController.LastRuntimeError : string.Empty;
            inlineErrorText.text = message ?? string.Empty;
            SetDisplayed(inlineErrorText, !string.IsNullOrWhiteSpace(message));
        }

        private void RefreshMenuPanel()
        {
            if (panelTitleText == null || menuContentRoot == null)
            {
                return;
            }

            panelTitleText.text = selectedPanel switch
            {
                PanelKind.Actions => "Actions",
                PanelKind.Points => "Points",
                PanelKind.Quests => "Quests",
                _ => "Tickets",
            };

            UpdateTabState();

            var content = menuContentRoot.contentContainer;
            content.Clear();

            switch (selectedPanel)
            {
                case PanelKind.Actions:
                    BuildActionsPanel(content);
                    break;
                case PanelKind.Points:
                    BuildPointsPanel(content);
                    break;
                case PanelKind.Quests:
                    BuildQuestsPanel(content);
                    break;
                case PanelKind.Tickets:
                    BuildTicketsPanel(content);
                    break;
            }

            ApplyFonts(content);
        }

        private void RefreshMapPanel()
        {
            if (mapContentRoot == null || mapTitleText == null)
            {
                return;
            }

            var activeScene = SceneManager.GetActiveScene();
            mapTitleText.text = string.IsNullOrWhiteSpace(activeScene.name)
                ? "Map"
                : PrettySceneName(activeScene.name) + " is active now.";

            var content = mapContentRoot.contentContainer;
            content.Clear();

            var scenes = ResolveAvailableScenes();
            if (scenes.Count == 0)
            {
                content.Add(CreateEmptyState("No worlds are ready yet."));
                ApplyFonts(content);
                return;
            }

            for (var index = 0; index < scenes.Count; index += 1)
            {
                var scene = scenes[index];
                var isActive = string.Equals(activeScene.name, scene.SceneName, StringComparison.Ordinal);
                content.Add(CreateStandardCard(
                    "SceneCard_" + index,
                    scene.DisplayName,
                    null,
                    isActive ? "This world is active now." : "Open this world.",
                    null,
                    null,
                    isActive ? "standard-card--scene-active" : null,
                    new StandardCardButtonData
                    {
                        Label = isActive ? "Active" : "Open",
                        VariantClass = isActive ? "pill-button--muted" : "pill-button--sky",
                        Enabled = !isActive,
                        OnClick = () =>
                        {
                            if (isActive)
                            {
                                CloseOverlays();
                                return;
                            }

                            overlayMode = OverlayMode.None;
                            SceneManager.LoadScene(scene.SceneName, LoadSceneMode.Single);
                            RefreshUi();
                        },
                    }));
            }

            ApplyFonts(content);
        }

        private void RefreshRequestConfirmation()
        {
            if (requestConfirmRoot == null || requestConfirmPromptText == null || requestConfirmErrorText == null || requestConfirmPrimaryLabel == null || requestConfirmButton == null)
            {
                return;
            }

            var isActive = pendingRequest != null;
            SetDisplayed(requestConfirmRoot, isActive);
            if (!isActive)
            {
                return;
            }

            requestConfirmPromptText.text = pendingRequest.Kind == RequestKind.Action
                ? "Did you do " + pendingRequest.Label + "?"
                : "Do you want " + pendingRequest.Label + "?";
            requestConfirmErrorText.text = requestErrorMessage ?? string.Empty;
            SetDisplayed(requestConfirmErrorText, !string.IsNullOrWhiteSpace(requestErrorMessage));
            requestConfirmButton.SetEnabled(!isSubmittingRequest);
            requestConfirmPrimaryLabel.text = isSubmittingRequest ? "Sending..." : "Yes";
        }

        private void BuildActionsPanel(VisualElement parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null || snapshot.AvailableActions.Count == 0)
            {
                parent.Add(CreateEmptyState("No actions right now."));
                return;
            }

            var grid = new VisualElement();
            grid.name = "ActionGrid";
            grid.AddToClassList("card-grid");
            parent.Add(grid);

            for (var index = 0; index < snapshot.AvailableActions.Count; index += 1)
            {
                var action = snapshot.AvailableActions[index];
                grid.Add(CreateActionCard(action));
            }
        }

        private void BuildPointsPanel(VisualElement parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null)
            {
                parent.Add(CreateEmptyState("No points yet."));
                return;
            }

            parent.Add(CreateStandardCard(
                "PointsTodayCard",
                "Points today",
                snapshot.TodayPointsSummary != null
                    ? snapshot.TodayPointsSummary.Total.ToString(CultureInfo.InvariantCulture)
                    : "0"));

            if (snapshot.PointTypes.Count == 0)
            {
                parent.Add(CreateEmptyState("No points yet."));
                return;
            }

            for (var index = 0; index < snapshot.PointTypes.Count; index += 1)
            {
                var pointType = snapshot.PointTypes[index];
                parent.Add(CreateStandardCard(
                    "PointCard_" + pointType.Id,
                    pointType.Name,
                    snapshotStore != null
                        ? snapshotStore.GetBalance(pointType.Id).ToString(CultureInfo.InvariantCulture)
                        : "0"));
            }
        }

        private void BuildQuestsPanel(VisualElement parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null)
            {
                parent.Add(CreateEmptyState("No quests right now."));
                return;
            }

            var hasAnyQuests =
                snapshot.ActiveQuests.Count > 0 ||
                snapshot.PlannedQuests.Count > 0 ||
                snapshot.CompletedQuests.Count > 0 ||
                snapshot.CanceledQuests.Count > 0;

            if (!hasAnyQuests)
            {
                parent.Add(CreateEmptyState("No quests right now."));
                return;
            }

            BuildQuestProgressSection(parent, "Active now", snapshot.ActiveQuests);
            BuildQuestBookSection(parent, "Up next", snapshot.PlannedQuests);
            BuildQuestBookSection(parent, "Finished", snapshot.CompletedQuests);
            BuildQuestBookSection(parent, "Stopped", snapshot.CanceledQuests);
        }

        private void BuildQuestProgressSection(VisualElement parent, string title, List<QuestProgressSnapshot> quests)
        {
            if (quests == null || quests.Count == 0)
            {
                return;
            }

            parent.Add(CreateSectionHeading(title));
            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                var footer = !string.IsNullOrWhiteSpace(quest.UnlockName)
                    ? "Prize: " + quest.UnlockName
                    : string.Empty;
                var meta = quest.IsCompleted ? "Ready to collect" : quest.ProgressLabel;
                parent.Add(CreateStandardCard(
                    "QuestCard_" + quest.QuestId,
                    quest.QuestName,
                    null,
                    quest.ChallengeLabel,
                    meta,
                    footer));
            }
        }

        private void BuildQuestBookSection(VisualElement parent, string title, List<QuestBookEntrySnapshot> quests)
        {
            if (quests == null || quests.Count == 0)
            {
                return;
            }

            parent.Add(CreateSectionHeading(title));
            for (var index = 0; index < quests.Count; index += 1)
            {
                var quest = quests[index];
                var status = !string.IsNullOrWhiteSpace(quest.CompletedAt)
                    ? "Finished"
                    : !string.IsNullOrWhiteSpace(quest.ActivatedAt)
                        ? "Started"
                        : "Waiting";
                var footer = !string.IsNullOrWhiteSpace(quest.UnlockName)
                    ? "Prize: " + quest.UnlockName
                    : string.Empty;
                parent.Add(CreateStandardCard(
                    title.Replace(" ", string.Empty) + "QuestCard_" + quest.QuestId,
                    quest.QuestName,
                    null,
                    status,
                    quest.ProgressLabel,
                    footer));
            }
        }

        private void BuildTicketsPanel(VisualElement parent)
        {
            var snapshot = snapshotStore?.CurrentSnapshot;
            if (snapshot == null || snapshot.TicketCatalog.Count == 0)
            {
                parent.Add(CreateEmptyState("No tickets right now."));
                return;
            }

            for (var index = 0; index < snapshot.TicketCatalog.Count; index += 1)
            {
                var ticket = snapshot.TicketCatalog[index];
                var variantClass = TicketVariantClasses[index % TicketVariantClasses.Length];
                var canRequest = ticket.Affordable && ticket.Availability != null && ticket.Availability.Allowed;
                var buttonLabel = canRequest
                    ? "Ask Parent!"
                    : ticket.Affordable
                        ? "Wait"
                        : "Earn " + Mathf.Max(0, ticket.CostPoints - snapshotStore.GetBalance(ticket.PointTypeId))
                            .ToString(CultureInfo.InvariantCulture) + " " + GetPointTypeName(ticket.PointTypeId);
                parent.Add(CreateStandardCard(
                    "TicketCard_" + ticket.Id,
                    ticket.Name,
                    null,
                    FormatPointsLabel(ticket.PointTypeId, ticket.CostPoints, false),
                    null,
                    null,
                    variantClass,
                    new StandardCardButtonData
                    {
                        Label = buttonLabel,
                        VariantClass = canRequest ? "pill-button--light" : "pill-button--ghost-light",
                        Enabled = canRequest,
                        OnClick = () =>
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
                        },
                    }));
            }
        }

        private VisualElement CreateActionCard(ActionCatalogEntrySnapshot action)
        {
            if (actionCardTemplate == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires the UI Toolkit action card template.");
            }

            var template = actionCardTemplate.CloneTree();
            var card = template.Q<VisualElement>("ActionCardRoot") ?? template;
            card.name = "ActionCard_" + action.Id;

            var title = card.Q<Label>("ActionCardTitle");
            var points = card.Q<Label>("ActionCardPoints");
            var image = card.Q<VisualElement>("ActionCardImage");
            var button = card.Q<VisualElement>("ActionCardButton");
            var buttonLabel = card.Q<Label>("ActionCardButtonLabel");

            if (title != null)
            {
                title.text = action.Name ?? string.Empty;
            }

            if (points != null)
            {
                points.text = FormatPointsLabel(action.PointTypeId, action.PointsAwarded, true);
            }

            if (image != null && defaultActionImage != null)
            {
                image.style.backgroundImage = new StyleBackground(defaultActionImage);
            }

            var isAllowed = action.Availability != null && action.Availability.Allowed;
            ConfigureButton(button, buttonLabel, isAllowed ? "Done" : "Wait", isAllowed ? "pill-button--done" : "pill-button--muted", isAllowed, () =>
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

            ApplyFonts(card);
            ApplySurfaceArt(card);
            return card;
        }

        private VisualElement CreateStandardCard(
            string name,
            string title,
            string value = null,
            string body = null,
            string meta = null,
            string footer = null,
            string variantClass = null,
            StandardCardButtonData buttonData = null)
        {
            if (standardCardTemplate == null)
            {
                throw new MissingReferenceException("KidOverlayUi requires the UI Toolkit standard card template.");
            }

            var template = standardCardTemplate.CloneTree();
            var card = template.Q<VisualElement>("StandardCardRoot") ?? template;
            card.name = name;

            if (!string.IsNullOrWhiteSpace(variantClass))
            {
                card.AddToClassList(variantClass);
            }

            SetLabelText(card.Q<Label>("StandardCardTitle"), title, true);
            SetLabelText(card.Q<Label>("StandardCardValue"), value, false);
            SetLabelText(card.Q<Label>("StandardCardBody"), body, false);
            SetLabelText(card.Q<Label>("StandardCardMeta"), meta, false);
            SetLabelText(card.Q<Label>("StandardCardFooter"), footer, false);

            var buttonRow = card.Q<VisualElement>("StandardCardButtonRow");
            var button = card.Q<VisualElement>("StandardCardButton");
            var buttonLabel = card.Q<Label>("StandardCardButtonLabel");

            if (buttonData != null)
            {
                SetDisplayed(buttonRow, true);
                ConfigureButton(button, buttonLabel, buttonData.Label, buttonData.VariantClass, buttonData.Enabled, buttonData.OnClick);
            }
            else
            {
                SetDisplayed(buttonRow, false);
            }

            ApplyFonts(card);
            ApplySurfaceArt(card);
            return card;
        }

        private static void SetLabelText(Label label, string text, bool alwaysShow)
        {
            if (label == null)
            {
                return;
            }

            label.text = text ?? string.Empty;
            SetDisplayed(label, alwaysShow || !string.IsNullOrWhiteSpace(text));
        }

        private void ConfigureButton(VisualElement button, Label label, string text, string variantClass, bool enabled, Action onClick)
        {
            if (button == null)
            {
                return;
            }

            SetSingleClass(button, ButtonVariantClasses, variantClass);
            button.SetEnabled(enabled);
            if (label != null)
            {
                label.text = text ?? string.Empty;
            }

            BindClickable(button, onClick);
        }

        private static void BindClickable(VisualElement element, Action onClick)
        {
            if (element == null || onClick == null)
            {
                return;
            }

            if (element.ClassListContains(ClickableBoundClass))
            {
                return;
            }

            element.AddToClassList(ClickableBoundClass);
            element.pickingMode = PickingMode.Position;
            MakeDescendantsIgnorePicking(element);
            element.RegisterCallback<PointerDownEvent>(_ =>
            {
                if (!element.enabledInHierarchy)
                {
                    return;
                }

                element.AddToClassList(ClickableArmedClass);
            }, TrickleDown.TrickleDown);
            element.RegisterCallback<PointerUpEvent>(evt =>
            {
                var shouldInvoke =
                    element.enabledInHierarchy &&
                    element.ClassListContains(ClickableArmedClass) &&
                    element.worldBound.Contains(evt.position);

                element.RemoveFromClassList(ClickableArmedClass);
                if (shouldInvoke)
                {
                    onClick.Invoke();
                }
            }, TrickleDown.TrickleDown);
            element.RegisterCallback<PointerLeaveEvent>(_ =>
            {
                element.RemoveFromClassList(ClickableArmedClass);
            }, TrickleDown.TrickleDown);
            element.RegisterCallback<PointerCancelEvent>(_ =>
            {
                element.RemoveFromClassList(ClickableArmedClass);
            }, TrickleDown.TrickleDown);
        }

        private Label CreateSectionHeading(string text)
        {
            var label = new Label(text ?? string.Empty);
            label.AddToClassList("section-heading");
            label.AddToClassList("font-bold");
            ApplyFonts(label);
            return label;
        }

        private Label CreateEmptyState(string message)
        {
            var label = new Label(message ?? string.Empty);
            label.AddToClassList("standard-card__meta");
            label.AddToClassList("font-bold");
            ApplyFonts(label);
            return label;
        }

        private void UpdateTabState()
        {
            foreach (var entry in tabButtons)
            {
                if (entry.Value == null)
                {
                    continue;
                }

                entry.Value.EnableInClassList("is-active", entry.Key == selectedPanel);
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

        private void RefreshDialogLine()
        {
            if (dialogBodyText == null || dialogHintText == null)
            {
                return;
            }

            dialogBodyText.text = currentDialogLineIndex >= 0 && currentDialogLineIndex < dialogLines.Count
                ? dialogLines[currentDialogLineIndex]
                : string.Empty;
            dialogHintText.text = currentDialogLineIndex < dialogLines.Count - 1 ? "Tap to continue" : "Tap to close";
        }

        private void AdvanceDialog()
        {
            if (!isDialogVisible)
            {
                return;
            }

            currentDialogLineIndex += 1;
            if (currentDialogLineIndex < dialogLines.Count)
            {
                RefreshDialogLine();
                return;
            }

            isDialogVisible = false;
            dialogLines.Clear();
            SetDisplayed(dialogOverlayRoot, false);
            activeDialogCompletion?.TrySetResult(true);
            activeDialogCompletion = null;
            RefreshUi();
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

                resolved.Add(new ResolvedSceneOption(
                    option.SceneName,
                    string.IsNullOrWhiteSpace(option.DisplayName)
                        ? PrettySceneName(option.SceneName)
                        : option.DisplayName));
            }

            if (resolved.Count > 0)
            {
                return resolved;
            }

            var activeScene = SceneManager.GetActiveScene();
            if (!string.IsNullOrWhiteSpace(activeScene.name))
            {
                resolved.Add(new ResolvedSceneOption(activeScene.name, PrettySceneName(activeScene.name)));
            }

            return resolved;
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
                if (string.Equals(snapshot.PointTypes[index].Id, pointTypeId, StringComparison.Ordinal))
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
            return string.IsNullOrWhiteSpace(sceneName) ? "World" : sceneName.Replace('_', ' ');
        }

        private static string ResolveDialogToneClass(string tone)
        {
            switch ((tone ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "calm":
                    return "tone--calm";
                case "cozy":
                    return "tone--cozy";
                default:
                    return "tone--sunny";
            }
        }

        private static void SetDisplayed(VisualElement element, bool visible)
        {
            if (element == null)
            {
                return;
            }

            element.EnableInClassList("is-hidden", !visible);
            element.style.display = visible ? DisplayStyle.Flex : DisplayStyle.None;
        }

        private static void SetSingleClass(VisualElement element, IReadOnlyList<string> variants, string activeVariant)
        {
            if (element == null)
            {
                return;
            }

            for (var index = 0; index < variants.Count; index += 1)
            {
                element.EnableInClassList(variants[index], string.Equals(variants[index], activeVariant, StringComparison.Ordinal));
            }
        }

        private void ApplySurfaceArt(VisualElement scope)
        {
            if (scope == null)
            {
                return;
            }

            var cardSurfaces = scope.Query<VisualElement>(className: "card-surface").ToList();
            for (var index = 0; index < cardSurfaces.Count; index += 1)
            {
                ApplySurfaceArt(cardSurfaces[index], cardSurfaces[index].ClassListContains("card-surface--lg") ? largeCardArt : smallCardArt);
            }

            var buttonSurfaces = scope.Query<VisualElement>(className: "button-surface").ToList();
            for (var index = 0; index < buttonSurfaces.Count; index += 1)
            {
                BindButtonSurfaceState(buttonSurfaces[index]);
                ApplySurfaceArt(buttonSurfaces[index], ResolveButtonArt(buttonSurfaces[index]));
            }

            var texturedSurfaces = scope.Query<VisualElement>(className: "surface-texture--paper").ToList();
            for (var index = 0; index < texturedSurfaces.Count; index += 1)
            {
                ApplyPaperTexture(texturedSurfaces[index]);
            }
        }

        private void ApplySurfaceArt(VisualElement element, Texture2D artTexture)
        {
            if (element == null || artTexture == null)
            {
                return;
            }

            element.style.backgroundImage = new StyleBackground(artTexture);
        }

        private Texture2D ResolveButtonArt(VisualElement element)
        {
            if (element == null)
            {
                return null;
            }

            var isLarge = element.ClassListContains("button-surface--lg");
            var isPressed = element.ClassListContains(ButtonSurfacePressedClass);
            if (isLarge)
            {
                return isPressed ? largeButtonPressedArt ?? largeButtonArt : largeButtonArt;
            }

            return isPressed ? smallButtonPressedArt ?? smallButtonArt : smallButtonArt;
        }

        private void BindButtonSurfaceState(VisualElement button)
        {
            if (button == null || button.ClassListContains(ButtonSurfaceBoundClass))
            {
                return;
            }

            button.AddToClassList(ButtonSurfaceBoundClass);
            MakeDescendantsIgnorePicking(button);
            button.RegisterCallback<PointerDownEvent>(_ =>
            {
                button.AddToClassList(ButtonSurfacePressedClass);
                ApplySurfaceArt(button, ResolveButtonArt(button));
            }, TrickleDown.TrickleDown);
            button.RegisterCallback<PointerUpEvent>(_ =>
            {
                button.RemoveFromClassList(ButtonSurfacePressedClass);
                ApplySurfaceArt(button, ResolveButtonArt(button));
            }, TrickleDown.TrickleDown);
            button.RegisterCallback<PointerLeaveEvent>(_ =>
            {
                button.RemoveFromClassList(ButtonSurfacePressedClass);
                ApplySurfaceArt(button, ResolveButtonArt(button));
            }, TrickleDown.TrickleDown);
            button.RegisterCallback<PointerCancelEvent>(_ =>
            {
                button.RemoveFromClassList(ButtonSurfacePressedClass);
                ApplySurfaceArt(button, ResolveButtonArt(button));
            }, TrickleDown.TrickleDown);
        }

        private static void MakeDescendantsIgnorePicking(VisualElement element)
        {
            if (element == null)
            {
                return;
            }

            var descendants = element.Query<VisualElement>().ToList();
            for (var index = 0; index < descendants.Count; index += 1)
            {
                if (ReferenceEquals(descendants[index], element))
                {
                    continue;
                }

                descendants[index].pickingMode = PickingMode.Ignore;
            }
        }

        private void ApplyPaperTexture(VisualElement element)
        {
            if (element == null || paperTexture == null)
            {
                return;
            }

            element.style.backgroundImage = new StyleBackground(paperTexture);
            element.pickingMode = PickingMode.Ignore;
        }

        private static void ApplyFonts(VisualElement scope)
        {
            if (scope == null)
            {
                return;
            }

            ApplyFont(scope, FontRegularClasses, UiFontProvider.GetRegularUiFont());
            ApplyFont(scope, FontBoldClasses, UiFontProvider.GetBoldUiFont());
        }

        private static void ApplyFont(VisualElement scope, IReadOnlyList<string> classes, Font font)
        {
            if (scope == null || font == null)
            {
                return;
            }

            var definition = new StyleFontDefinition(FontDefinition.FromFont(font));
            for (var classIndex = 0; classIndex < classes.Count; classIndex += 1)
            {
                var texts = scope.Query<TextElement>(className: classes[classIndex]).ToList();
                for (var textIndex = 0; textIndex < texts.Count; textIndex += 1)
                {
                    texts[textIndex].style.unityFontDefinition = definition;
                }
            }
        }
    }
}

using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
#if UNITY_EDITOR
using UnityEditor;
#endif

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(UIDocument))]
    public sealed class KidOverlayUi : MonoBehaviour
    {
        private const string PanelSettingsAssetPath = "Assets/UI/Toolkit/GrowRuntimePanelSettings.asset";
        private const string OverlayTreeAssetPath = "Assets/UI/Toolkit/Shell/GrowOverlayShell.uxml";
        private const string StandardCardTemplateAssetPath = "Assets/UI/Toolkit/Cards/StandardCard.uxml";
        private const string FontConfigAssetPath = "Assets/UI/UiFontConfig.asset";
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
            Map = 1,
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
        [SerializeField] private Texture2D smallCardArt;
        [SerializeField] private Texture2D largeCardArt;
        [SerializeField] private Texture2D smallButtonArt;
        [SerializeField] private Texture2D smallButtonPressedArt;
        [SerializeField] private Texture2D largeButtonArt;
        [SerializeField] private Texture2D largeButtonPressedArt;
        [SerializeField] private Texture2D paperTexture;
        [SerializeField] private PanelSettings panelSettingsAsset;
        [SerializeField] private VisualTreeAsset overlayTreeAsset;
        [SerializeField] private VisualTreeAsset standardCardTemplate;
        [SerializeField] private UiFontConfig uiFontConfig;

        private readonly List<string> dialogLines = new List<string>();

        private OverlayMode overlayMode = OverlayMode.None;
        private bool uiInitialized;

        private VisualElement root;
        private VisualElement floatingButtonsRoot;
        private VisualElement mapOverlayRoot;
        private VisualElement dialogOverlayRoot;
        private VisualElement dialogPanel;
        private ScrollView mapContentRoot;
        private Label mapTitleText;
        private Label dialogSpeakerText;
        private Label dialogBodyText;
        private Label dialogHintText;

        private TaskCompletionSource<bool> activeDialogCompletion;
        private int currentDialogLineIndex;
        private bool isDialogVisible;

        private static readonly string[] FontRegularClasses = { "font-regular" };
        private static readonly string[] FontBoldClasses = { "font-bold" };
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
            AssignDefaultUiAssetsInEditor();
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

        private void OnValidate()
        {
            AssignDefaultUiAssetsInEditor();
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

        }

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            RefreshUi();
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            RefreshUi();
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
            AssignDefaultUiAssetsInEditor();
            UiFontProvider.SetFontConfig(uiFontConfig);

            if (panelSettingsAsset == null ||
                overlayTreeAsset == null ||
                standardCardTemplate == null ||
                uiFontConfig == null)
            {
                throw new InvalidOperationException(
                    "KidOverlayUi is missing required UI assets. Expected assets under Assets/UI/Toolkit and a UiFontConfig at Assets/UI/UiFontConfig.asset.");
            }
        }

        private void AssignDefaultUiAssetsInEditor()
        {
#if UNITY_EDITOR
            panelSettingsAsset ??= AssetDatabase.LoadAssetAtPath<PanelSettings>(PanelSettingsAssetPath);
            overlayTreeAsset ??= AssetDatabase.LoadAssetAtPath<VisualTreeAsset>(OverlayTreeAssetPath);
            standardCardTemplate ??= AssetDatabase.LoadAssetAtPath<VisualTreeAsset>(StandardCardTemplateAssetPath);
            uiFontConfig ??= AssetDatabase.LoadAssetAtPath<UiFontConfig>(FontConfigAssetPath);
#endif
        }

        private void QueryElements()
        {
            floatingButtonsRoot = root.Q<VisualElement>("FloatingButtons");
            mapOverlayRoot = root.Q<VisualElement>("MapOverlay");
            dialogOverlayRoot = root.Q<VisualElement>("DialogOverlay");
            dialogPanel = root.Q<VisualElement>("DialogPanel");

            mapTitleText = root.Q<Label>("MapTitle");
            dialogSpeakerText = root.Q<Label>("DialogSpeaker");
            dialogBodyText = root.Q<Label>("DialogBody");
            dialogHintText = root.Q<Label>("DialogHint");

            mapContentRoot = root.Q<ScrollView>("MapContent");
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
                bootstrapController?.OpenMenu();
            });
            BindClickable(root.Q<VisualElement>("MapBackdropButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("MapCloseButton"), CloseOverlays);
            BindClickable(root.Q<VisualElement>("DialogBackdropButton"), AdvanceDialog);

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
            SetDisplayed(mapOverlayRoot, overlayMode == OverlayMode.Map);
            SetDisplayed(dialogOverlayRoot, isDialogVisible);

            RefreshMapPanel();
            ApplySurfaceArt(root);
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

        private void CloseOverlays()
        {
            overlayMode = OverlayMode.None;
            RefreshUi();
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

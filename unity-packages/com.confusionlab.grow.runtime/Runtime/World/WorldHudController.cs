using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WorldHudController : MonoBehaviour
    {
        private const string TopButtonsPrefabResourcePath = "Grow/WorldHudTopButtons";
        private const bool ShowDialogSpeakerName = false;
        private const int DialogWrapCharactersPerLine = 42;
        private const int HudButtonFontSize = 64;
        private const int HudTitleFontSize = 64;
        private const int HudDialogSpeakerFontSize = 68;
        private const int HudDialogBodyFontSize = 56;
        private const float DialogPanelViewportY = 0.16f;
        private const float DialogPanelWidthFactor = 0.92f;
        private const float DialogPanelHeightFactor = 0.18f;
        private const float DialogTextDistanceFromCamera = 0.9f;
        private const float DialogBodyViewportPaddingX = 0.04f;
        private const float DialogBodyViewportPaddingY = 0.06f;
        private const float DialogWordRevealStaggerSeconds = 0.1f;
        private const float DialogWordFadeDurationSeconds = 0.16f;
        private const float HudButtonCharacterSizeFactor = 0.16f;
        private const float HudMapTitleCharacterSizeFactor = 0.085f;
        private const float HudDialogSpeakerCharacterSizeFactor = 0.055f;
        private const float HudDialogBodyCharacterSizeFactor = 0.042f;
        private static readonly Regex DialogTokenRegex = new Regex(@"\S+|\s+", RegexOptions.Compiled);

        private sealed class HudQuad
        {
            public GameObject Root;
            public Transform Transform;
            public Renderer Renderer;
            public Collider Collider;
            public TextMesh Label;
            public bool PreserveScale;
            public bool PreserveLabelLayout;
        }

        private sealed class DialogToken
        {
            public string Value;
            public bool IsWord;
        }

        public static WorldHudController Instance { get; private set; }

        private readonly List<string> dialogLines = new List<string>();
        private readonly List<string> availableSceneNames = new List<string>();
        private readonly List<HudQuad> mapSceneButtons = new List<HudQuad>();
        private readonly List<DialogToken> dialogTokens = new List<DialogToken>();

        private BootstrapController bootstrapController;
        private Camera activeCamera;
        private Transform visualsRoot;
        private GameObject topButtonsRoot;
        private Font hudFont;
        private HudQuad mapButton;
        private HudQuad menuButton;
        private HudQuad mapBackdrop;
        private HudQuad mapPanel;
        private HudQuad mapTitle;
        private HudQuad dialogBackdrop;
        private HudQuad dialogPanel;
        private TextMesh dialogSpeakerText;
        private TextMesh dialogBodyText;
        private TaskCompletionSource<bool> activeDialogCompletion;
        private int currentDialogLineIndex;
        private bool isMapVisible;
        private bool isDialogVisible;
        private bool isDialogLineAnimating;
        private int dialogWordCount;
        private int dialogTalkSoundWordIndex = -1;
        private float dialogAnimationStartedAt;
        private string currentDialogWrappedLine = string.Empty;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void EnsureInstanceExists()
        {
            EnsureInstance();
        }

        public static WorldHudController EnsureInstance()
        {
            if (Instance != null)
            {
                return Instance;
            }

            var existing = FindFirstObjectByType<WorldHudController>();
            if (existing != null)
            {
                Instance = existing;
                return existing;
            }

            var controllerObject = new GameObject("WorldHudController");
            DontDestroyOnLoad(controllerObject);
            return controllerObject.AddComponent<WorldHudController>();
        }

        public void HandleHudAction(string actionId)
        {
            if (string.IsNullOrWhiteSpace(actionId))
            {
                return;
            }

            if (string.Equals(actionId, "toggle_map", StringComparison.Ordinal))
            {
                if (!isDialogVisible)
                {
                    SetMapVisible(!isMapVisible);
                }
                return;
            }

            if (string.Equals(actionId, "open_menu", StringComparison.Ordinal))
            {
                (bootstrapController ?? BootstrapController.Instance)?.OpenMenu();
                if (bootstrapController == null && BootstrapController.Instance == null)
                {
                    NativeBridge.EmitOpenMenu();
                }
                return;
            }

            if (string.Equals(actionId, "close_map", StringComparison.Ordinal))
            {
                SetMapVisible(false);
                return;
            }

            if (string.Equals(actionId, "dialog_next", StringComparison.Ordinal))
            {
                AdvanceDialog();
                return;
            }

            const string scenePrefix = "scene:";
            if (actionId.StartsWith(scenePrefix, StringComparison.Ordinal))
            {
                var sceneName = actionId.Substring(scenePrefix.Length).Trim();
                if (string.IsNullOrWhiteSpace(sceneName))
                {
                    return;
                }

                SetMapVisible(false);
                if (!string.Equals(SceneManager.GetActiveScene().name, sceneName, StringComparison.Ordinal))
                {
                    SceneManager.LoadScene(sceneName, LoadSceneMode.Single);
                }
            }
        }

        public Task ShowDialogAsync(IReadOnlyList<string> lines, string speakerName, string tone)
        {
            EnsureVisuals();
            if (dialogBackdrop == null || dialogPanel == null || dialogSpeakerText == null || dialogBodyText == null)
            {
                Debug.LogWarning("WorldHudController could not show dialog because the world HUD is not ready.");
                return Task.CompletedTask;
            }

            dialogLines.Clear();
            if (lines != null)
            {
                for (var index = 0; index < lines.Count; index += 1)
                {
                    if (!string.IsNullOrWhiteSpace(lines[index]))
                    {
                        dialogLines.Add(lines[index].Trim());
                    }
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
            isMapVisible = false;

            dialogSpeakerText.text = ShowDialogSpeakerName && !string.IsNullOrWhiteSpace(speakerName)
                ? speakerName.Trim()
                : string.Empty;
            ApplyDialogTone(tone);
            RefreshDialogLine();
            RefreshVisibility();
            return activeDialogCompletion.Task;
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
        }

        private void OnEnable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            SceneManager.sceneLoaded += HandleSceneLoaded;
            AttachDependencies();
            RebuildAvailableScenes();
            EnsureVisuals();
            RefreshVisibility();
        }

        private void Update()
        {
            AttachDependencies();
            EnsureVisuals();

            var resolvedCamera = ResolveCamera();
            if (resolvedCamera == null)
            {
                return;
            }

            if (activeCamera != resolvedCamera)
            {
                activeCamera = resolvedCamera;
                InputSystemSupport.EnsurePointerInputReady(activeCamera);
            }

            LayoutVisuals(activeCamera);
            UpdateDialogLineAnimation();
        }

        private void OnDisable()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
        }

        private void OnDestroy()
        {
            SceneManager.sceneLoaded -= HandleSceneLoaded;
            if (Instance == this)
            {
                Instance = null;
            }
        }

        private void HandleSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            AttachDependencies();
            RebuildAvailableScenes();
            SetMapVisible(false);
        }

        private void AttachDependencies()
        {
            if (bootstrapController == null)
            {
                bootstrapController = BootstrapController.Instance != null
                    ? BootstrapController.Instance
                    : FindFirstObjectByType<BootstrapController>();
            }
        }

        private Camera ResolveCamera()
        {
            if (Camera.main != null)
            {
                return Camera.main;
            }

            return FindFirstObjectByType<Camera>();
        }

        private void EnsureVisuals()
        {
            if (visualsRoot != null)
            {
                return;
            }

            visualsRoot = new GameObject("WorldHudVisuals").transform;
            visualsRoot.SetParent(transform, false);

            EnsureTopButtons();

            mapBackdrop = CreatePanel("MapBackdrop", new Color(0.11f, 0.18f, 0.27f, 0.26f), "close_map");
            mapPanel = CreatePanel("MapPanel", new Color(0.99f, 0.95f, 0.88f, 0.98f));
            mapTitle = CreateLabel("MapTitle", "Worlds", HudTitleFontSize, new Color(0.15f, 0.28f, 0.4f), visualsRoot);

            dialogBackdrop = CreatePanel("DialogBackdrop", new Color(0.11f, 0.18f, 0.27f, 0f), "dialog_next");
            dialogPanel = CreatePanel("DialogAnchor", new Color(1f, 1f, 1f, 0f));
            if (dialogPanel.Renderer != null)
            {
                dialogPanel.Renderer.enabled = false;
            }

            if (dialogPanel.Collider != null)
            {
                dialogPanel.Collider.enabled = false;
            }

            dialogSpeakerText = CreateText("DialogSpeaker", visualsRoot, HudDialogSpeakerFontSize, new Color(0.22f, 0.39f, 0.57f), TextAnchor.UpperLeft);
            dialogBodyText = CreateText("DialogBody", visualsRoot, HudDialogBodyFontSize, new Color(0.17f, 0.2f, 0.24f), TextAnchor.LowerCenter);

            RebuildMapButtons();
            RefreshVisibility();
        }

        private void EnsureTopButtons()
        {
            if (topButtonsRoot != null)
            {
                mapButton ??= BindPrefabHudQuad(topButtonsRoot.transform.Find("MapButton"), preserveScale: true, preserveLabelLayout: true);
                menuButton ??= BindPrefabHudQuad(topButtonsRoot.transform.Find("MenuButton"), preserveScale: true, preserveLabelLayout: true);
                if (mapButton != null && menuButton != null)
                {
                    return;
                }
            }

            var prefab = Resources.Load<GameObject>(TopButtonsPrefabResourcePath);
            if (prefab == null)
            {
                Debug.LogError($"WorldHudController could not load top button prefab at Resources/{TopButtonsPrefabResourcePath}.prefab");
                return;
            }

            topButtonsRoot = Instantiate(prefab, visualsRoot, false);
            topButtonsRoot.name = prefab.name;

            mapButton = BindPrefabHudQuad(topButtonsRoot.transform.Find("MapButton"), preserveScale: true, preserveLabelLayout: true);
            menuButton = BindPrefabHudQuad(topButtonsRoot.transform.Find("MenuButton"), preserveScale: true, preserveLabelLayout: true);

            if (mapButton == null || menuButton == null)
            {
                Debug.LogError("WorldHudController top button prefab is missing MapButton or MenuButton.");
            }
        }

        private void LayoutVisuals(Camera worldCamera)
        {
            var viewportWidth = GetViewportWorldWidth(worldCamera, 1f);
            var viewportHeight = GetViewportWorldHeight(worldCamera, 1f);

            LayoutQuad(mapBackdrop, worldCamera, new Vector2(0.5f, 0.5f), new Vector2(viewportWidth, viewportHeight), 1.05f);
            LayoutQuad(mapPanel, worldCamera, new Vector2(0.5f, 0.56f), new Vector2(viewportWidth * 0.58f, viewportHeight * 0.55f), 1.04f);
            LayoutText(
                mapTitle.Label,
                mapPanel.Transform.position + (mapPanel.Transform.up * (mapPanel.Transform.localScale.y * 0.34f)) - (mapPanel.Transform.forward * 0.08f),
                mapPanel.Transform.rotation,
                mapPanel.Transform.localScale.y * HudMapTitleCharacterSizeFactor
            );
            LayoutMapButtons();

            LayoutQuad(dialogBackdrop, worldCamera, new Vector2(0.5f, 0.5f), new Vector2(viewportWidth, viewportHeight), 0.99f);
            LayoutQuad(
                dialogPanel,
                worldCamera,
                new Vector2(0.5f, DialogPanelViewportY),
                new Vector2(viewportWidth * DialogPanelWidthFactor, viewportHeight * DialogPanelHeightFactor),
                0.98f);
            LayoutDialogTexts(worldCamera);
        }

        private void LayoutMapButtons()
        {
            if (mapPanel == null)
            {
                return;
            }

            var panelScale = mapPanel.Transform.localScale;
            var buttonWidth = panelScale.x * 0.72f;
            var buttonHeight = panelScale.y * 0.19f;
            var startY = panelScale.y * 0.1f;
            var spacing = panelScale.y * 0.24f;

            for (var index = 0; index < mapSceneButtons.Count; index += 1)
            {
                var button = mapSceneButtons[index];
                if (button == null || button.Transform == null)
                {
                    continue;
                }

                button.Transform.position = mapPanel.Transform.position +
                    (mapPanel.Transform.up * (startY - spacing * index)) -
                    (mapPanel.Transform.forward * 0.08f);
                button.Transform.rotation = mapPanel.Transform.rotation;
                button.Transform.localScale = new Vector3(buttonWidth, buttonHeight, 0.06f);
                LayoutTextQuad(button, Vector2.zero, HudButtonCharacterSizeFactor);
            }
        }

        private void LayoutDialogTexts(Camera worldCamera)
        {
            if (dialogPanel == null || worldCamera == null)
            {
                return;
            }

            var panelScale = dialogPanel.Transform.localScale;
            var panelPosition = dialogPanel.Transform.position;
            var rotation = dialogPanel.Transform.rotation;
            var right = dialogPanel.Transform.right;
            var up = dialogPanel.Transform.up;
            var forward = dialogPanel.Transform.forward;

            LayoutText(
                dialogSpeakerText,
                panelPosition + (right * (-panelScale.x * 0.38f)) + (up * (panelScale.y * 0.2f)) - (forward * 0.08f),
                rotation,
                panelScale.y * HudDialogSpeakerCharacterSizeFactor
            );
            LayoutText(
                dialogBodyText,
                worldCamera.ViewportToWorldPoint(new Vector3(0.5f, DialogBodyViewportPaddingY, DialogTextDistanceFromCamera)),
                rotation,
                panelScale.y * HudDialogBodyCharacterSizeFactor
            );
            FitAndClampTextToViewport(
                dialogBodyText,
                worldCamera,
                DialogTextDistanceFromCamera,
                DialogBodyViewportPaddingX,
                DialogBodyViewportPaddingY);
        }

        private void RebuildAvailableScenes()
        {
            availableSceneNames.Clear();
            for (var buildIndex = 0; buildIndex < SceneManager.sceneCountInBuildSettings; buildIndex += 1)
            {
                var scenePath = SceneUtility.GetScenePathByBuildIndex(buildIndex);
                if (string.IsNullOrWhiteSpace(scenePath))
                {
                    continue;
                }

                var sceneName = Path.GetFileNameWithoutExtension(scenePath);
                if (string.IsNullOrWhiteSpace(sceneName) ||
                    string.Equals(sceneName, "Bootstrap", StringComparison.Ordinal))
                {
                    continue;
                }

                availableSceneNames.Add(sceneName);
            }

            RebuildMapButtons();
        }

        private void RebuildMapButtons()
        {
            if (visualsRoot == null)
            {
                return;
            }

            for (var index = 0; index < mapSceneButtons.Count; index += 1)
            {
                if (mapSceneButtons[index]?.Root != null)
                {
                    Destroy(mapSceneButtons[index].Root);
                }
            }

            mapSceneButtons.Clear();
            for (var index = 0; index < availableSceneNames.Count; index += 1)
            {
                var sceneName = availableSceneNames[index];
                var button = CreateButton(
                    "SceneButton_" + sceneName,
                    PrettySceneName(sceneName),
                    new Color(0.59f, 0.82f, 0.63f),
                    "scene:" + sceneName,
                    visualsRoot);
                mapSceneButtons.Add(button);
            }
        }

        private void SetMapVisible(bool isVisible)
        {
            isMapVisible = isVisible;
            RefreshVisibility();
        }

        private void RefreshVisibility()
        {
            SetHudQuadActive(mapButton, !isDialogVisible);
            SetHudQuadActive(menuButton, !isDialogVisible);

            SetHudQuadActive(mapBackdrop, isMapVisible);
            SetHudQuadActive(mapPanel, isMapVisible);
            SetHudQuadActive(mapTitle, isMapVisible);
            for (var index = 0; index < mapSceneButtons.Count; index += 1)
            {
                SetHudQuadActive(mapSceneButtons[index], isMapVisible);
            }

            SetHudQuadActive(dialogBackdrop, isDialogVisible);
            SetHudQuadActive(dialogPanel, isDialogVisible);
            SetTextActive(dialogSpeakerText, isDialogVisible && ShowDialogSpeakerName);
            SetTextActive(dialogBodyText, isDialogVisible);
        }

        private void RefreshDialogLine()
        {
            if (dialogBodyText == null)
            {
                return;
            }

            var currentLine = currentDialogLineIndex >= 0 && currentDialogLineIndex < dialogLines.Count
                ? dialogLines[currentDialogLineIndex]
                : string.Empty;
            currentDialogWrappedLine = WrapText(currentLine, DialogWrapCharactersPerLine);
            BeginDialogLineAnimation(currentDialogWrappedLine);
        }

        private void AdvanceDialog()
        {
            if (!isDialogVisible)
            {
                return;
            }

            if (isDialogLineAnimating)
            {
                CompleteDialogLineAnimation();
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
            dialogTokens.Clear();
            currentDialogWrappedLine = string.Empty;
            isDialogLineAnimating = false;
            dialogTalkSoundWordIndex = -1;
            CharacterMover2D.Instance?.ClearQueuedTalkPulses();
            RefreshVisibility();
            activeDialogCompletion?.TrySetResult(true);
            activeDialogCompletion = null;
        }

        private void ApplyDialogTone(string tone)
        {
            if (dialogPanel?.Renderer == null || !dialogPanel.Renderer.enabled)
            {
                return;
            }

            var normalizedTone = string.IsNullOrWhiteSpace(tone) ? string.Empty : tone.Trim().ToLowerInvariant();
            var color = normalizedTone switch
            {
                "calm" => new Color(0.92f, 0.97f, 1f, 0.98f),
                "cozy" => new Color(1f, 0.95f, 0.9f, 0.98f),
                "warning" => new Color(1f, 0.9f, 0.86f, 0.98f),
                "highlight" => new Color(1f, 0.97f, 0.85f, 0.98f),
                _ => new Color(1f, 0.98f, 0.92f, 0.98f),
            };

            dialogPanel.Renderer.sharedMaterial.color = color;
        }

        private HudQuad CreateButton(string name, string label, Color color, string actionId, Transform parent = null)
        {
            var button = CreatePanel(name, color, actionId, parent);
            button.Label = CreateText(name + "_Label", button.Transform, HudButtonFontSize, Color.white, TextAnchor.MiddleCenter);
            button.Label.text = label ?? string.Empty;
            return button;
        }

        private HudQuad CreatePanel(string name, Color color, string actionId = null, Transform parent = null)
        {
            var root = GameObject.CreatePrimitive(PrimitiveType.Cube);
            root.name = name;
            root.transform.SetParent(parent != null ? parent : visualsRoot, false);

            var renderer = root.GetComponent<Renderer>();
            renderer.sharedMaterial = CreateMaterial(color);
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            renderer.receiveShadows = false;

            var interactive = root.AddComponent<WorldHudInteractive>();
            interactive.Initialize(this, actionId);

            return new HudQuad
            {
                Root = root,
                Transform = root.transform,
                Renderer = renderer,
                Collider = root.GetComponent<Collider>(),
            };
        }

        private HudQuad CreateLabel(string name, string text, int fontSize, Color color, Transform parent)
        {
            var labelObject = new GameObject(name);
            labelObject.transform.SetParent(parent, false);
            var textMesh = labelObject.AddComponent<TextMesh>();
            textMesh.text = text ?? string.Empty;
            textMesh.font = ResolveHudFont();
            textMesh.fontSize = fontSize;
            textMesh.color = color;
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAlignment.Center;
            ApplyFontMaterial(textMesh);

            return new HudQuad
            {
                Root = labelObject,
                Transform = labelObject.transform,
                Renderer = labelObject.GetComponent<Renderer>(),
                Label = textMesh,
            };
        }

        private TextMesh CreateText(string name, Transform parent, int fontSize, Color color, TextAnchor anchor)
        {
            var textObject = new GameObject(name);
            textObject.transform.SetParent(parent, false);

            var textMesh = textObject.AddComponent<TextMesh>();
            textMesh.text = string.Empty;
            textMesh.font = ResolveHudFont();
            textMesh.fontSize = fontSize;
            textMesh.color = color;
            textMesh.anchor = anchor;
            textMesh.alignment = anchor switch
            {
                TextAnchor.UpperCenter => TextAlignment.Center,
                TextAnchor.MiddleCenter => TextAlignment.Center,
                TextAnchor.LowerCenter => TextAlignment.Center,
                TextAnchor.UpperRight => TextAlignment.Right,
                TextAnchor.MiddleRight => TextAlignment.Right,
                TextAnchor.LowerRight => TextAlignment.Right,
                _ => TextAlignment.Left,
            };
            textMesh.characterSize = 0.08f;
            textMesh.richText = true;
            ApplyFontMaterial(textMesh);

            var renderer = textObject.GetComponent<Renderer>();
            if (renderer != null)
            {
                renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                renderer.receiveShadows = false;
            }

            return textMesh;
        }

        private static void ApplyFontMaterial(TextMesh textMesh)
        {
            if (textMesh == null || textMesh.font == null)
            {
                return;
            }

            var renderer = textMesh.GetComponent<Renderer>();
            if (renderer != null)
            {
                renderer.sharedMaterial = textMesh.font.material;
            }
        }

        private Font ResolveHudFont()
        {
            if (hudFont != null)
            {
                return hudFont;
            }

            if (topButtonsRoot != null)
            {
                var uiText = topButtonsRoot.GetComponentInChildren<Text>(true);
                if (uiText != null && uiText.font != null)
                {
                    hudFont = uiText.font;
                    return hudFont;
                }
            }

            return null;
        }

        private void BeginDialogLineAnimation(string wrappedLine)
        {
            dialogTokens.Clear();
            dialogWordCount = 0;
            dialogTalkSoundWordIndex = -1;
            dialogAnimationStartedAt = Time.unscaledTime;
            isDialogLineAnimating = !string.IsNullOrWhiteSpace(wrappedLine);
            CharacterMover2D.Instance?.SetTalkPulseLoopRequested(isDialogLineAnimating);

            if (!isDialogLineAnimating)
            {
                dialogBodyText.text = string.Empty;
                return;
            }

            var matches = DialogTokenRegex.Matches(wrappedLine);
            for (var index = 0; index < matches.Count; index += 1)
            {
                var value = matches[index].Value;
                var isWord = !string.IsNullOrWhiteSpace(value);
                dialogTokens.Add(new DialogToken
                {
                    Value = value,
                    IsWord = isWord,
                });

                if (isWord)
                {
                    dialogWordCount += 1;
                }
            }

            if (dialogWordCount == 0)
            {
                dialogBodyText.text = wrappedLine;
                isDialogLineAnimating = false;
                CharacterMover2D.Instance?.SetTalkPulseLoopRequested(false);
                return;
            }

            dialogBodyText.text = BuildAnimatedDialogLine(0, 0f);
            TryPlayDialogTalkSound(0);
        }

        private void UpdateDialogLineAnimation()
        {
            if (!isDialogVisible || !isDialogLineAnimating || dialogBodyText == null)
            {
                return;
            }

            var elapsed = Mathf.Max(0f, Time.unscaledTime - dialogAnimationStartedAt);
            var fullyVisibleWordCount = Mathf.Clamp(
                Mathf.FloorToInt(elapsed / DialogWordRevealStaggerSeconds),
                0,
                dialogWordCount);

            var activeWordAlpha = 1f;
            if (fullyVisibleWordCount < dialogWordCount)
            {
                var activeWordElapsed = elapsed - (fullyVisibleWordCount * DialogWordRevealStaggerSeconds);
                activeWordAlpha = Mathf.Clamp01(activeWordElapsed / DialogWordFadeDurationSeconds);
            }

            dialogBodyText.text = BuildAnimatedDialogLine(fullyVisibleWordCount, activeWordAlpha);
            TryPlayDialogTalkSound(Mathf.Min(fullyVisibleWordCount, dialogWordCount - 1));

            if (fullyVisibleWordCount >= dialogWordCount && activeWordAlpha >= 1f)
            {
                CompleteDialogLineAnimation();
            }
        }

        private void CompleteDialogLineAnimation()
        {
            if (dialogBodyText == null)
            {
                return;
            }

            isDialogLineAnimating = false;
            dialogTalkSoundWordIndex = -1;
            CharacterMover2D.Instance?.SetTalkPulseLoopRequested(false);
            dialogBodyText.text = currentDialogWrappedLine;
        }

        private void TryPlayDialogTalkSound(int wordIndex)
        {
            if (wordIndex < 0 || wordIndex == dialogTalkSoundWordIndex)
            {
                return;
            }

            dialogTalkSoundWordIndex = wordIndex;
            CharacterActor.Instance?.PlayRandomTalkSound();
        }

        private string BuildAnimatedDialogLine(int fullyVisibleWordCount, float activeWordAlpha)
        {
            if (dialogTokens.Count == 0)
            {
                return currentDialogWrappedLine;
            }

            var builder = new StringBuilder(currentDialogWrappedLine.Length + 64);
            var seenWordCount = 0;
            var baseColor = dialogBodyText != null ? (Color32)dialogBodyText.color : new Color32(43, 51, 61, 255);

            for (var index = 0; index < dialogTokens.Count; index += 1)
            {
                var token = dialogTokens[index];
                if (!token.IsWord)
                {
                    builder.Append(token.Value);
                    continue;
                }

                if (seenWordCount < fullyVisibleWordCount)
                {
                    builder.Append(token.Value);
                }
                else if (seenWordCount == fullyVisibleWordCount)
                {
                    AppendColoredToken(builder, token.Value, baseColor, activeWordAlpha);
                }
                else
                {
                    AppendColoredToken(builder, token.Value, baseColor, 0f);
                }

                seenWordCount += 1;
            }

            return builder.ToString();
        }

        private static void AppendColoredToken(StringBuilder builder, string value, Color32 color, float opacity)
        {
            var alpha = (byte)Mathf.Clamp(Mathf.RoundToInt(color.a * Mathf.Clamp01(opacity)), 0, 255);
            builder.Append("<color=#");
            builder.Append(color.r.ToString("X2"));
            builder.Append(color.g.ToString("X2"));
            builder.Append(color.b.ToString("X2"));
            builder.Append(alpha.ToString("X2"));
            builder.Append('>');
            builder.Append(value);
            builder.Append("</color>");
        }

        private static void SetHudQuadActive(HudQuad quad, bool isActive)
        {
            if (quad?.Root == null)
            {
                return;
            }

            quad.Root.SetActive(isActive);
        }

        private static void SetTextActive(TextMesh textMesh, bool isActive)
        {
            if (textMesh == null)
            {
                return;
            }

            textMesh.gameObject.SetActive(isActive);
        }

        private static void LayoutQuad(HudQuad quad, Camera worldCamera, Vector2 viewportAnchor, Vector2 size, float distanceFromCamera)
        {
            if (quad?.Transform == null || worldCamera == null)
            {
                return;
            }

            var worldPoint = worldCamera.ViewportToWorldPoint(new Vector3(viewportAnchor.x, viewportAnchor.y, distanceFromCamera));
            quad.Transform.position = worldPoint;
            quad.Transform.rotation = worldCamera.transform.rotation;
            if (!quad.PreserveScale)
            {
                quad.Transform.localScale = new Vector3(size.x, size.y, 0.06f);
            }

            if (quad.Label != null && !quad.PreserveLabelLayout)
            {
                LayoutTextQuad(quad, Vector2.zero, HudButtonCharacterSizeFactor);
            }
        }

        private HudQuad BindPrefabHudQuad(Transform target, bool preserveScale, bool preserveLabelLayout)
        {
            if (target == null)
            {
                return null;
            }

            var root = target.gameObject;
            var interactive = root.GetComponent<WorldHudInteractive>();
            interactive?.Bind(this);

            return new HudQuad
            {
                Root = root,
                Transform = target,
                Renderer = root.GetComponent<Renderer>(),
                Collider = root.GetComponent<Collider>(),
                Label = root.GetComponentInChildren<TextMesh>(true),
                PreserveScale = preserveScale,
                PreserveLabelLayout = preserveLabelLayout,
            };
        }

        private static void LayoutTextQuad(HudQuad quad, Vector2 localPosition, float characterSizeFactor)
        {
            if (quad?.Label == null)
            {
                return;
            }

            quad.Label.transform.localPosition = new Vector3(localPosition.x, localPosition.y, -0.56f);
            quad.Label.transform.localRotation = Quaternion.identity;
            quad.Label.characterSize = Mathf.Max(0.01f, quad.Transform.localScale.y * characterSizeFactor);
        }

        private static void LayoutText(TextMesh textMesh, Vector3 worldPosition, Quaternion rotation, float characterSize)
        {
            if (textMesh == null)
            {
                return;
            }

            textMesh.transform.position = worldPosition;
            textMesh.transform.rotation = rotation;
            textMesh.characterSize = Mathf.Max(0.01f, characterSize);
        }

        private static void FitAndClampTextToViewport(
            TextMesh textMesh,
            Camera worldCamera,
            float distanceFromCamera,
            float viewportPaddingX,
            float viewportPaddingY)
        {
            if (textMesh == null || worldCamera == null)
            {
                return;
            }

            var renderer = textMesh.GetComponent<Renderer>();
            if (renderer == null)
            {
                return;
            }

            var left = worldCamera.ViewportToWorldPoint(new Vector3(viewportPaddingX, 0.5f, distanceFromCamera));
            var right = worldCamera.ViewportToWorldPoint(new Vector3(1f - viewportPaddingX, 0.5f, distanceFromCamera));
            var bottom = worldCamera.ViewportToWorldPoint(new Vector3(0.5f, viewportPaddingY, distanceFromCamera));
            var top = worldCamera.ViewportToWorldPoint(new Vector3(0.5f, 1f - viewportPaddingY, distanceFromCamera));
            var maxWidth = Mathf.Abs(right.x - left.x);
            var maxHeight = Mathf.Abs(top.y - bottom.y);

            var bounds = renderer.bounds;
            var scaleFactor = 1f;

            if (bounds.size.x > maxWidth && bounds.size.x > Mathf.Epsilon)
            {
                scaleFactor = Mathf.Min(scaleFactor, maxWidth / bounds.size.x);
            }

            if (bounds.size.y > maxHeight && bounds.size.y > Mathf.Epsilon)
            {
                scaleFactor = Mathf.Min(scaleFactor, maxHeight / bounds.size.y);
            }

            if (scaleFactor < 1f)
            {
                textMesh.characterSize = Mathf.Max(0.01f, textMesh.characterSize * scaleFactor);
                bounds = renderer.bounds;
            }

            var extents = bounds.extents;
            var position = textMesh.transform.position;
            var minX = left.x + extents.x;
            var maxX = right.x - extents.x;

            if (minX <= maxX)
            {
                position.x = Mathf.Clamp(position.x, minX, maxX);
            }

            textMesh.transform.position = position;
        }

        private static float GetViewportWorldWidth(Camera worldCamera, float distanceFromCamera)
        {
            var left = worldCamera.ViewportToWorldPoint(new Vector3(0f, 0.5f, distanceFromCamera));
            var right = worldCamera.ViewportToWorldPoint(new Vector3(1f, 0.5f, distanceFromCamera));
            return Mathf.Abs(right.x - left.x);
        }

        private static float GetViewportWorldHeight(Camera worldCamera, float distanceFromCamera)
        {
            var bottom = worldCamera.ViewportToWorldPoint(new Vector3(0.5f, 0f, distanceFromCamera));
            var top = worldCamera.ViewportToWorldPoint(new Vector3(0.5f, 1f, distanceFromCamera));
            return Mathf.Abs(top.y - bottom.y);
        }

        private static Material CreateMaterial(Color color)
        {
            var shader = Shader.Find("Sprites/Default");
            if (shader == null)
            {
                shader = Shader.Find("Unlit/Color");
            }

            var material = new Material(shader);
            material.color = color;
            return material;
        }

        private static string PrettySceneName(string sceneName)
        {
            return string.IsNullOrWhiteSpace(sceneName) ? "World" : sceneName.Replace('_', ' ').Trim();
        }

        private static string WrapText(string text, int maxCharactersPerLine)
        {
            if (string.IsNullOrWhiteSpace(text) || maxCharactersPerLine <= 0)
            {
                return text ?? string.Empty;
            }

            var words = text.Trim().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length == 0)
            {
                return string.Empty;
            }

            var lines = new List<string>();
            var currentLine = words[0];
            for (var index = 1; index < words.Length; index += 1)
            {
                var nextWord = words[index];
                if ((currentLine.Length + 1 + nextWord.Length) > maxCharactersPerLine)
                {
                    lines.Add(currentLine);
                    currentLine = nextWord;
                    continue;
                }

                currentLine += " " + nextWord;
            }

            lines.Add(currentLine);
            return string.Join("\n", lines);
        }
    }
}

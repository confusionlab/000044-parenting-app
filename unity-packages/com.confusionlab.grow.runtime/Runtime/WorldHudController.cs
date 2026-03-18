using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class WorldHudController : MonoBehaviour
    {
        private const string TopButtonsPrefabResourcePath = "Grow/WorldHudTopButtons";
        private const bool ShowDialogSpeakerName = false;
        private const int DialogWrapCharactersPerLine = 28;
        private const int HudButtonFontSize = 64;
        private const int HudTitleFontSize = 64;
        private const int HudDialogSpeakerFontSize = 68;
        private const int HudDialogBodyFontSize = 40;
        private const int HudDialogHintFontSize = 28;
        private const float HudButtonCharacterSizeFactor = 0.16f;
        private const float HudMapTitleCharacterSizeFactor = 0.085f;
        private const float HudDialogSpeakerCharacterSizeFactor = 0.055f;
        private const float HudDialogBodyCharacterSizeFactor = 0.03f;
        private const float HudDialogHintCharacterSizeFactor = 0.02f;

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

        public static WorldHudController Instance { get; private set; }

        private readonly List<string> dialogLines = new List<string>();
        private readonly List<string> availableSceneNames = new List<string>();
        private readonly List<HudQuad> mapSceneButtons = new List<HudQuad>();

        private BootstrapController bootstrapController;
        private Camera activeCamera;
        private Transform visualsRoot;
        private GameObject topButtonsRoot;
        private HudQuad mapButton;
        private HudQuad menuButton;
        private HudQuad mapBackdrop;
        private HudQuad mapPanel;
        private HudQuad mapTitle;
        private HudQuad dialogBackdrop;
        private HudQuad dialogPanel;
        private TextMesh dialogSpeakerText;
        private TextMesh dialogBodyText;
        private TextMesh dialogHintText;
        private TaskCompletionSource<bool> activeDialogCompletion;
        private int currentDialogLineIndex;
        private bool isMapVisible;
        private bool isDialogVisible;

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
            if (dialogBackdrop == null || dialogPanel == null || dialogSpeakerText == null || dialogBodyText == null || dialogHintText == null)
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
            dialogPanel = CreatePanel("DialogPanel", new Color(1f, 0.98f, 0.92f, 0.98f), "dialog_next");
            dialogSpeakerText = CreateText("DialogSpeaker", visualsRoot, HudDialogSpeakerFontSize, new Color(0.22f, 0.39f, 0.57f), TextAnchor.MiddleLeft);
            dialogBodyText = CreateText("DialogBody", visualsRoot, HudDialogBodyFontSize, new Color(0.17f, 0.2f, 0.24f), TextAnchor.MiddleLeft);
            dialogHintText = CreateText("DialogHint", visualsRoot, HudDialogHintFontSize, new Color(0.42f, 0.48f, 0.56f), TextAnchor.MiddleCenter);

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
            LayoutQuad(dialogPanel, worldCamera, new Vector2(0.5f, 0.72f), new Vector2(viewportWidth * 0.72f, viewportHeight * 0.28f), 0.98f);
            LayoutDialogTexts();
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

        private void LayoutDialogTexts()
        {
            if (dialogPanel == null)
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
                panelPosition + (right * (-panelScale.x * 0.38f)) + (up * (panelScale.y * 0.24f)) - (forward * 0.08f),
                rotation,
                panelScale.y * HudDialogSpeakerCharacterSizeFactor
            );
            LayoutText(
                dialogBodyText,
                panelPosition + (right * (-panelScale.x * 0.39f)) + (up * (ShowDialogSpeakerName ? 0f : panelScale.y * 0.08f)) - (forward * 0.08f),
                rotation,
                panelScale.y * HudDialogBodyCharacterSizeFactor
            );
            LayoutText(
                dialogHintText,
                panelPosition + (up * (-panelScale.y * 0.32f)) - (forward * 0.08f),
                rotation,
                panelScale.y * HudDialogHintCharacterSizeFactor
            );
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
            SetTextActive(dialogHintText, isDialogVisible);
        }

        private void RefreshDialogLine()
        {
            if (dialogBodyText == null || dialogHintText == null)
            {
                return;
            }

            var currentLine = currentDialogLineIndex >= 0 && currentDialogLineIndex < dialogLines.Count
                ? dialogLines[currentDialogLineIndex]
                : string.Empty;
            dialogBodyText.text = WrapText(currentLine, DialogWrapCharactersPerLine);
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
            RefreshVisibility();
            activeDialogCompletion?.TrySetResult(true);
            activeDialogCompletion = null;
        }

        private void ApplyDialogTone(string tone)
        {
            if (dialogPanel?.Renderer == null)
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
            textMesh.fontSize = fontSize;
            textMesh.color = color;
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAlignment.Center;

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
            textMesh.fontSize = fontSize;
            textMesh.color = color;
            textMesh.anchor = anchor;
            textMesh.alignment = anchor == TextAnchor.MiddleCenter ? TextAlignment.Center : TextAlignment.Left;
            textMesh.characterSize = 0.08f;

            var renderer = textObject.GetComponent<Renderer>();
            if (renderer != null)
            {
                renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                renderer.receiveShadows = false;
            }

            return textMesh;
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

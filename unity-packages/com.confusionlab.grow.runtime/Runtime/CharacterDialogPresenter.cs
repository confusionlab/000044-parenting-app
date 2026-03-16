using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterDialogPresenter : MonoBehaviour
    {
        public static CharacterDialogPresenter Instance { get; private set; }

        private static readonly Color SunnyColor = ParseColor("#FFF2B8", new Color(1f, 0.95f, 0.72f, 1f));
        private static readonly Color CalmColor = ParseColor("#DFF3E5", new Color(0.87f, 0.95f, 0.9f, 1f));
        private static readonly Color CozyColor = ParseColor("#F8E4D5", new Color(0.97f, 0.89f, 0.84f, 1f));
        private static readonly Color InkColor = ParseColor("#18314A", new Color(0.09f, 0.19f, 0.29f, 1f));
        private static readonly Color InkSoftColor = ParseColor("#506172", new Color(0.31f, 0.38f, 0.45f, 1f));
        private static readonly Color OverlayColor = new Color(0f, 0f, 0f, 0.12f);

        private readonly List<string> currentLines = new List<string>();

        private Canvas canvas;
        private GameObject overlayRoot;
        private Image panelImage;
        private Text speakerText;
        private Text bodyText;
        private Text hintText;
        private TaskCompletionSource<bool> activeCompletion;
        private int currentLineIndex;
        private bool isVisible;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void EnsureInstanceExists()
        {
            EnsureInstance();
        }

        public static CharacterDialogPresenter EnsureInstance()
        {
            if (Instance != null)
            {
                return Instance;
            }

            var presenterObject = new GameObject("CharacterDialogPresenter");
            DontDestroyOnLoad(presenterObject);
            return presenterObject.AddComponent<CharacterDialogPresenter>();
        }

        public Task ShowLinesAsync(IReadOnlyList<string> lines, string speakerName, string tone)
        {
            if (lines == null || lines.Count == 0)
            {
                return Task.CompletedTask;
            }

            EnsureUi();

            if (activeCompletion != null && !activeCompletion.Task.IsCompleted)
            {
                activeCompletion.TrySetResult(false);
            }

            currentLines.Clear();
            for (var index = 0; index < lines.Count; index += 1)
            {
                if (!string.IsNullOrWhiteSpace(lines[index]))
                {
                    currentLines.Add(lines[index].Trim());
                }
            }

            if (currentLines.Count == 0)
            {
                return Task.CompletedTask;
            }

            currentLineIndex = 0;
            activeCompletion = new TaskCompletionSource<bool>();
            speakerText.text = string.IsNullOrWhiteSpace(speakerName) ? "Friend" : speakerName.Trim();
            panelImage.color = ResolveToneColor(tone);
            overlayRoot.SetActive(true);
            isVisible = true;
            RefreshCurrentLine();
            return activeCompletion.Task;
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

        private void Update()
        {
            if (!isVisible)
            {
                return;
            }

            if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return))
            {
                Advance();
            }
        }

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }
        }

        private void EnsureUi()
        {
            if (canvas != null)
            {
                return;
            }

            EnsureEventSystem();

            var canvasObject = new GameObject("CharacterDialogCanvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasObject.transform.SetParent(transform, false);
            canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 220;

            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1366f, 1024f);
            scaler.matchWidthOrHeight = 0.5f;

            var canvasRect = canvasObject.GetComponent<RectTransform>();
            Stretch(canvasRect);

            overlayRoot = CreateButtonRoot(canvasRect, Advance);
            overlayRoot.SetActive(false);

            var panel = CreateImage("DialogPanel", overlayRoot.transform, ResolveToneColor("sunny"));
            panelImage = panel;
            var panelRect = panel.rectTransform;
            panelRect.anchorMin = new Vector2(0.5f, 0f);
            panelRect.anchorMax = new Vector2(0.5f, 0f);
            panelRect.pivot = new Vector2(0.5f, 0f);
            panelRect.sizeDelta = new Vector2(780f, 260f);
            panelRect.anchoredPosition = new Vector2(0f, 64f);

            var vertical = panel.gameObject.AddComponent<VerticalLayoutGroup>();
            vertical.padding = new RectOffset(34, 34, 28, 28);
            vertical.spacing = 14f;
            vertical.childAlignment = TextAnchor.UpperLeft;
            vertical.childControlHeight = false;
            vertical.childForceExpandHeight = false;
            vertical.childForceExpandWidth = true;

            var layoutElement = panel.gameObject.AddComponent<LayoutElement>();
            layoutElement.preferredWidth = 780f;
            layoutElement.preferredHeight = 260f;

            speakerText = CreateText("Speaker", panel.transform, 32, FontStyle.Bold, InkColor, TextAnchor.UpperLeft);
            bodyText = CreateText("Body", panel.transform, 40, FontStyle.Normal, InkColor, TextAnchor.UpperLeft);
            bodyText.horizontalOverflow = HorizontalWrapMode.Wrap;
            bodyText.verticalOverflow = VerticalWrapMode.Overflow;

            hintText = CreateText("Hint", panel.transform, 24, FontStyle.Normal, InkSoftColor, TextAnchor.LowerRight);
            hintText.text = "Tap to continue";
        }

        private void RefreshCurrentLine()
        {
            bodyText.text = currentLineIndex >= 0 && currentLineIndex < currentLines.Count
                ? currentLines[currentLineIndex]
                : string.Empty;
            hintText.text = currentLineIndex < currentLines.Count - 1 ? "Tap to continue" : "Tap to close";
        }

        private void Advance()
        {
            if (!isVisible)
            {
                return;
            }

            currentLineIndex += 1;
            if (currentLineIndex < currentLines.Count)
            {
                RefreshCurrentLine();
                return;
            }

            isVisible = false;
            overlayRoot.SetActive(false);
            activeCompletion?.TrySetResult(true);
            activeCompletion = null;
        }

        private static GameObject CreateButtonRoot(Transform parent, Action onClick)
        {
            var root = new GameObject("DialogOverlay", typeof(RectTransform), typeof(Image), typeof(Button));
            root.transform.SetParent(parent, false);

            var rect = root.GetComponent<RectTransform>();
            Stretch(rect);

            var image = root.GetComponent<Image>();
            image.color = OverlayColor;

            var button = root.GetComponent<Button>();
            button.targetGraphic = image;
            button.onClick.AddListener(() => onClick?.Invoke());

            return root;
        }

        private static Image CreateImage(string name, Transform parent, Color color)
        {
            var imageObject = new GameObject(name, typeof(RectTransform), typeof(Image));
            imageObject.transform.SetParent(parent, false);
            var image = imageObject.GetComponent<Image>();
            image.color = color;
            image.type = Image.Type.Sliced;
            return image;
        }

        private static Text CreateText(
            string name,
            Transform parent,
            int fontSize,
            FontStyle fontStyle,
            Color color,
            TextAnchor alignment)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(parent, false);

            var text = textObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            text.fontSize = fontSize;
            text.fontStyle = fontStyle;
            text.color = color;
            text.alignment = alignment;
            text.supportRichText = false;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            return text;
        }

        private static void EnsureEventSystem()
        {
            if (FindFirstObjectByType<EventSystem>() != null)
            {
                return;
            }

            var eventSystemObject = new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));
            DontDestroyOnLoad(eventSystemObject);
        }

        private static Color ResolveToneColor(string tone)
        {
            switch ((tone ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "calm":
                    return CalmColor;
                case "cozy":
                    return CozyColor;
                default:
                    return SunnyColor;
            }
        }

        private static Color ParseColor(string hex, Color fallback)
        {
            return ColorUtility.TryParseHtmlString(hex, out var color) ? color : fallback;
        }

        private static void Stretch(RectTransform rectTransform)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.one;
            rectTransform.offsetMin = Vector2.zero;
            rectTransform.offsetMax = Vector2.zero;
        }
    }
}

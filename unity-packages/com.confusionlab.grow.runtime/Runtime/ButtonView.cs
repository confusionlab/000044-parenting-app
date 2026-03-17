using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(RectTransform))]
    public sealed class ButtonView : MonoBehaviour
    {
        public enum SizingMode
        {
            Fixed = 0,
            FillWidth = 1,
            FitToContent = 2,
        }

        private const string ContentNodeName = "Content";
        private const string IconNodeName = "Icon";
        private const string LabelNodeName = "Label";
        private const string CardSurfaceShaderName = "UI/ConfusionLab/CardSurface";

        [Header("Authoring | Art")]
        [SerializeField] private Sprite normalSprite;
        [SerializeField] private Sprite pressedSprite;
        [SerializeField] private Texture paperTexture;
        [SerializeField] private Color backgroundColor = Color.white;
        [SerializeField] [Range(0f, 1f)] private float paperTextureIntensity = 0.18f;
        [SerializeField] private Vector2 paperTextureTileSize = new Vector2(256f, 256f);

        [Header("Authoring | Layout")]
        [SerializeField] private Vector4 contentPadding = new Vector4(40f, 12f, 40f, 12f);
        [SerializeField] private float contentSpacing = 12f;
        [SerializeField] private Vector2 iconSize = new Vector2(40f, 40f);
        [SerializeField] private int labelFontSize = 58;
        [SerializeField] private FontStyle labelFontStyle = FontStyle.Bold;
        [SerializeField] private TextAnchor labelAlignment = TextAnchor.MiddleCenter;
        [SerializeField] private SizingMode sizingMode = SizingMode.Fixed;

        [Header("Usage")]
        [SerializeField] private Color labelColor = Color.white;

        [Header("References")]
        [SerializeField] private Image backgroundImage;
        [SerializeField] private RectTransform contentRoot;
        [SerializeField] private Image iconImage;
        [SerializeField] private Text labelText;
        [SerializeField] private Button buttonComponent;
        [SerializeField] private LayoutElement iconLayoutElement;
        [SerializeField] private ContentSizeFitter contentSizeFitter;

        private Material runtimeSurfaceMaterial;

        public Button ButtonComponent => buttonComponent;
        public Text LabelText => labelText;
        public Image BackgroundGraphic => backgroundImage;
        public Image IconGraphic => iconImage;

        private void Reset()
        {
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void Awake()
        {
            if (Application.isPlaying)
            {
                EnsureHierarchy();
                ApplyAppearance();
                return;
            }

            ResolveReferences();
            ApplyAppearance(false);
        }

        private void OnEnable()
        {
            if (Application.isPlaying)
            {
                EnsureHierarchy();
                ApplyAppearance();
                return;
            }

            ResolveReferences();
            ApplyAppearance(false);
        }

        private void OnDisable()
        {
            DisposeRuntimeMaterial();
        }

        private void OnDestroy()
        {
            DisposeRuntimeMaterial();
        }

        private void OnValidate()
        {
            ResolveReferences();
            ApplyAppearance(false);
        }

        private void OnRectTransformDimensionsChange()
        {
            UpdateSurfaceMaterial();
        }

        public void SetLabel(string value)
        {
            EnsureHierarchy();
            if (labelText != null)
            {
                labelText.text = value ?? string.Empty;
            }
        }

        public void SetBackgroundColor(Color color)
        {
            backgroundColor = color;
            ApplyAppearance();
        }

        public void SetLabelColor(Color color)
        {
            labelColor = color;
            ApplyAppearance();
        }

        public void SetColors(Color background, Color label)
        {
            backgroundColor = background;
            labelColor = label;
            ApplyAppearance();
        }

        public void SetIcon(Sprite sprite)
        {
            SetIcon(sprite, Color.white);
        }

        public void SetIcon(Sprite sprite, Color color)
        {
            EnsureHierarchy();
            if (iconImage == null)
            {
                return;
            }

            iconImage.sprite = sprite;
            iconImage.color = color;
            ConfigureIcon(iconImage, iconLayoutElement);
        }

        public void ClearIcon()
        {
            SetIcon(null);
        }

        public void SetInteractable(bool isInteractable)
        {
            EnsureHierarchy();
            if (buttonComponent != null)
            {
                buttonComponent.interactable = isInteractable;
            }
        }

        public void SetSizingMode(SizingMode mode)
        {
            sizingMode = mode;
            EnsureHierarchy();
            ApplySizingMode();
        }

        public void SetFixedSize(Vector2 size)
        {
            EnsureHierarchy();
            sizingMode = SizingMode.Fixed;

            var rectTransform = (RectTransform)transform;
            rectTransform.sizeDelta = size;

            var layout = GetOrAddComponent<LayoutElement>(gameObject);
            layout.minWidth = size.x;
            layout.preferredWidth = size.x;
            layout.minHeight = size.y;
            layout.preferredHeight = size.y;
            layout.flexibleWidth = 0f;
            layout.flexibleHeight = 0f;

            ApplySizingMode();
            UpdateSurfaceMaterial();
        }

        public void SetPreferredSize(Vector2 size)
        {
            EnsureHierarchy();
            sizingMode = SizingMode.Fixed;

            var rectTransform = (RectTransform)transform;
            rectTransform.sizeDelta = size;

            var layout = GetOrAddComponent<LayoutElement>(gameObject);
            layout.minWidth = size.x;
            layout.preferredWidth = size.x;
            layout.minHeight = size.y;
            layout.preferredHeight = size.y;
            layout.flexibleWidth = 0f;
            layout.flexibleHeight = 0f;

            ApplySizingMode();
            UpdateSurfaceMaterial();
        }

#if UNITY_EDITOR
        public void ConfigureAuthoringSurface(Sprite normal, Sprite pressed, Texture paper, float intensity, Vector2 tileSize)
        {
            normalSprite = normal;
            pressedSprite = pressed;
            paperTexture = paper;
            paperTextureIntensity = Mathf.Clamp01(intensity);
            paperTextureTileSize = tileSize;
            EnsureHierarchy();
            ApplyAppearance();
        }

        public void ConfigureAuthoringLayout(
            Vector4 padding,
            int fontSize,
            FontStyle fontStyle,
            TextAnchor alignment,
            Vector2 authoringIconSize,
            float spacing)
        {
            contentPadding = padding;
            labelFontSize = Mathf.Max(1, fontSize);
            labelFontStyle = fontStyle;
            labelAlignment = alignment;
            iconSize = authoringIconSize;
            contentSpacing = spacing;
            EnsureHierarchy();
            ApplyAppearance();
        }
#endif

        private void EnsureHierarchy()
        {
            backgroundImage = GetOrAddComponent<Image>(gameObject);
            buttonComponent = GetOrAddComponent<Button>(gameObject);
            GetOrAddComponent<LayoutElement>(gameObject);
            contentSizeFitter = GetOrAddComponent<ContentSizeFitter>(gameObject);

            var content = EnsureChild(ContentNodeName, transform);
            MoveLegacyChildIfNeeded(LabelNodeName, transform, content);
            MoveLegacyChildIfNeeded(IconNodeName, transform, content);
            contentRoot = content;
            ConfigureContentRoot(contentRoot);
            ApplyPadding(contentRoot);

            var icon = EnsureChild(IconNodeName, contentRoot);
            iconImage = GetOrAddComponent<Image>(icon.gameObject);
            iconLayoutElement = GetOrAddComponent<LayoutElement>(icon.gameObject);
            ConfigureIcon(iconImage, iconLayoutElement);

            var label = EnsureChild(LabelNodeName, contentRoot);
            labelText = GetOrAddComponent<Text>(label.gameObject);
            ConfigureLabelLayout(label);
            EnsureLabelDefaults();
            ApplySizingMode();
        }

        private void ResolveReferences()
        {
            backgroundImage = backgroundImage != null ? backgroundImage : GetComponent<Image>();
            buttonComponent = buttonComponent != null ? buttonComponent : GetComponent<Button>();
            contentSizeFitter = contentSizeFitter != null ? contentSizeFitter : GetComponent<ContentSizeFitter>();

            if (contentRoot == null)
            {
                contentRoot = transform.Find(ContentNodeName) as RectTransform;
            }

            if (contentRoot != null)
            {
                if (iconImage == null || iconLayoutElement == null)
                {
                    var icon = contentRoot.Find(IconNodeName);
                    if (icon != null)
                    {
                        iconImage = iconImage != null ? iconImage : icon.GetComponent<Image>();
                        iconLayoutElement = iconLayoutElement != null ? iconLayoutElement : icon.GetComponent<LayoutElement>();
                    }
                }

                if (labelText == null)
                {
                    var label = contentRoot.Find(LabelNodeName);
                    labelText = label != null ? label.GetComponent<Text>() : null;
                }
            }
        }

        private void ApplyAppearance(bool mutateLayout = true)
        {
            if (backgroundImage == null || labelText == null || buttonComponent == null || contentRoot == null)
            {
                return;
            }

            ConfigureBackgroundImage(backgroundImage, normalSprite, backgroundColor);
            ConfigureButton(buttonComponent, backgroundImage, normalSprite, pressedSprite);

            backgroundImage.raycastTarget = true;

            EnsureLabelDefaults();
            labelText.color = labelColor;
            labelText.raycastTarget = false;

            if (mutateLayout)
            {
                ConfigureContentRoot(contentRoot);
                ConfigureIcon(iconImage, iconLayoutElement);
                ConfigureLabelLayout(labelText.rectTransform);
                ApplyPadding(contentRoot);
                ApplySizingMode();
            }

            UpdateSurfaceMaterial();
        }

        private void UpdateSurfaceMaterial()
        {
            if (backgroundImage == null)
            {
                return;
            }

            var shader = Shader.Find(CardSurfaceShaderName);
            if (shader == null)
            {
                backgroundImage.material = null;
                return;
            }

            EnsureRuntimeMaterial(shader);

            var rectTransform = transform as RectTransform;
            if (rectTransform == null)
            {
                return;
            }

            runtimeSurfaceMaterial.SetTexture("_PaperTex", paperTexture != null ? paperTexture : Texture2D.grayTexture);
            runtimeSurfaceMaterial.SetFloat("_PaperIntensity", paperTexture != null ? paperTextureIntensity : 0f);
            runtimeSurfaceMaterial.SetVector(
                "_PaperTileSize",
                new Vector4(
                    Mathf.Max(1f, paperTextureTileSize.x),
                    Mathf.Max(1f, paperTextureTileSize.y),
                    Mathf.Max(1f, rectTransform.rect.width),
                    Mathf.Max(1f, rectTransform.rect.height)));
            backgroundImage.material = runtimeSurfaceMaterial;
        }

        private void EnsureLabelDefaults()
        {
            if (labelText == null)
            {
                return;
            }

            if (string.IsNullOrEmpty(labelText.text))
            {
                labelText.text = "Done";
            }

            labelText.fontSize = Mathf.Max(1, labelFontSize);
            labelText.alignment = labelAlignment;
            labelText.alignByGeometry = true;
            labelText.horizontalOverflow = HorizontalWrapMode.Overflow;
            labelText.verticalOverflow = VerticalWrapMode.Overflow;
            labelText.supportRichText = false;
            UiFontProvider.ApplyFont(labelText, labelFontStyle);
        }

        private void ApplySizingMode()
        {
            var layout = GetComponent<LayoutElement>();
            if (layout == null)
            {
                return;
            }

            if (contentSizeFitter == null)
            {
                contentSizeFitter = GetComponent<ContentSizeFitter>();
                if (contentSizeFitter == null)
                {
                    return;
                }
            }

            contentSizeFitter.verticalFit = ContentSizeFitter.FitMode.Unconstrained;

            switch (sizingMode)
            {
                case SizingMode.FillWidth:
                    contentSizeFitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                    layout.flexibleWidth = 1f;
                    break;
                case SizingMode.FitToContent:
                    contentSizeFitter.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
                    layout.minWidth = -1f;
                    layout.preferredWidth = -1f;
                    layout.flexibleWidth = 0f;
                    break;
                default:
                    contentSizeFitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                    layout.flexibleWidth = 0f;
                    break;
            }
        }

        private static void ConfigureBackgroundImage(Image image, Sprite sprite, Color color)
        {
            image.sprite = sprite;
            image.color = color;
            image.type = sprite != null ? Image.Type.Sliced : Image.Type.Simple;
            image.preserveAspect = false;
        }

        private static void ConfigureButton(Button button, Image graphic, Sprite normal, Sprite pressed)
        {
            button.targetGraphic = graphic;
            button.transition = Selectable.Transition.SpriteSwap;

            var spriteState = button.spriteState;
            spriteState.highlightedSprite = normal;
            spriteState.selectedSprite = normal;
            spriteState.pressedSprite = pressed != null ? pressed : normal;
            spriteState.disabledSprite = normal;
            button.spriteState = spriteState;
        }

        private void ConfigureContentRoot(RectTransform rectTransform)
        {
            if (rectTransform == null)
            {
                return;
            }

            var layout = GetOrAddComponent<HorizontalLayoutGroup>(rectTransform.gameObject);
            layout.spacing = contentSpacing;
            layout.padding = new RectOffset(0, 0, 0, 0);
            layout.childAlignment = TextAnchor.MiddleCenter;
            layout.childControlWidth = false;
            layout.childControlHeight = false;
            layout.childForceExpandWidth = false;
            layout.childForceExpandHeight = false;
        }

        private void ConfigureIcon(Image icon, LayoutElement layout)
        {
            if (icon == null || layout == null)
            {
                return;
            }

            icon.preserveAspect = true;
            icon.raycastTarget = false;
            layout.minWidth = iconSize.x;
            layout.preferredWidth = iconSize.x;
            layout.minHeight = iconSize.y;
            layout.preferredHeight = iconSize.y;
            layout.flexibleWidth = 0f;
            layout.flexibleHeight = 0f;

            var isVisible = icon.sprite != null;
            icon.enabled = isVisible;
            if (icon.gameObject.activeSelf != isVisible)
            {
                icon.gameObject.SetActive(isVisible);
            }
        }

        private static void ConfigureLabelLayout(RectTransform rectTransform)
        {
            if (rectTransform == null)
            {
                return;
            }

            rectTransform.anchorMin = new Vector2(0f, 0f);
            rectTransform.anchorMax = new Vector2(1f, 1f);
            rectTransform.pivot = new Vector2(0.5f, 0.5f);
            rectTransform.offsetMin = Vector2.zero;
            rectTransform.offsetMax = Vector2.zero;
            rectTransform.anchoredPosition = Vector2.zero;
            rectTransform.localScale = Vector3.one;

            var layout = GetOrAddComponent<LayoutElement>(rectTransform.gameObject);
            layout.minWidth = -1f;
            layout.preferredWidth = -1f;
            layout.flexibleWidth = 1f;
            layout.minHeight = -1f;
            layout.preferredHeight = -1f;
            layout.flexibleHeight = 1f;
        }

        private static RectTransform EnsureChild(string name, Transform parent)
        {
            var child = parent.Find(name) as RectTransform;
            if (child != null)
            {
                return child;
            }

            var childObject = new GameObject(name, typeof(RectTransform));
            childObject.transform.SetParent(parent, false);
            return childObject.GetComponent<RectTransform>();
        }

        private static T GetOrAddComponent<T>(GameObject target) where T : Component
        {
            var component = target.GetComponent<T>();
            return component != null ? component : target.AddComponent<T>();
        }

        private void ApplyPadding(RectTransform rectTransform)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.one;
            rectTransform.pivot = new Vector2(0.5f, 0.5f);
            rectTransform.offsetMin = new Vector2(contentPadding.x, contentPadding.y);
            rectTransform.offsetMax = new Vector2(-contentPadding.z, -contentPadding.w);
            rectTransform.anchoredPosition = Vector2.zero;
            rectTransform.localScale = Vector3.one;
        }

        private static void MoveLegacyChildIfNeeded(string childName, Transform sourceParent, Transform destinationParent)
        {
            var child = sourceParent.Find(childName) as RectTransform;
            if (child == null || child.parent != sourceParent)
            {
                return;
            }

            child.SetParent(destinationParent, false);
        }

        private void EnsureRuntimeMaterial(Shader shader)
        {
            if (runtimeSurfaceMaterial != null && runtimeSurfaceMaterial.shader == shader)
            {
                return;
            }

            DisposeRuntimeMaterial();
            runtimeSurfaceMaterial = new Material(shader)
            {
                name = "ButtonSurface (Runtime)"
            };
            runtimeSurfaceMaterial.hideFlags = HideFlags.HideAndDontSave;
        }

        private void DisposeRuntimeMaterial()
        {
            if (runtimeSurfaceMaterial == null)
            {
                return;
            }

            if (backgroundImage != null && backgroundImage.material == runtimeSurfaceMaterial)
            {
                backgroundImage.material = null;
            }

            if (Application.isPlaying)
            {
                Destroy(runtimeSurfaceMaterial);
            }
            else
            {
                DestroyImmediate(runtimeSurfaceMaterial);
            }

            runtimeSurfaceMaterial = null;
        }
    }
}

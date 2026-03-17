using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(RectTransform))]
    public sealed class ButtonView : MonoBehaviour
    {
        private const string LabelNodeName = "Label";
        private const string CardSurfaceShaderName = "UI/ConfusionLab/CardSurface";

        [Header("Art")]
        [SerializeField] private Sprite normalSprite;
        [SerializeField] private Sprite pressedSprite;
        [SerializeField] private Texture paperTexture;
        [SerializeField] private Color backgroundColor = Color.white;
        [SerializeField] private Color labelColor = Color.white;
        [SerializeField] [Range(0f, 1f)] private float paperTextureIntensity = 0.18f;
        [SerializeField] private Vector2 paperTextureTileSize = new Vector2(256f, 256f);

        [Header("Layout")]
        [SerializeField] private Vector4 contentPadding = new Vector4(40f, 20f, 40f, 20f);

        [Header("References")]
        [SerializeField] private Image backgroundImage;
        [SerializeField] private Text labelText;
        [SerializeField] private Button buttonComponent;

        private Material runtimeSurfaceMaterial;

        public Button ButtonComponent => buttonComponent;
        public Text LabelText => labelText;
        public Image BackgroundGraphic => backgroundImage;

        private void Reset()
        {
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void Awake()
        {
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void OnEnable()
        {
            EnsureHierarchy();
            ApplyAppearance();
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
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void OnRectTransformDimensionsChange()
        {
            UpdateSurfaceMaterial();
        }

        public void SetArt(Sprite normal, Sprite pressed, Texture paper)
        {
            normalSprite = normal;
            pressedSprite = pressed;
            paperTexture = paper;
            EnsureHierarchy();
            ApplyAppearance();
        }

        public void SetBackgroundColor(Color color)
        {
            backgroundColor = color;
            ApplyAppearance();
        }

        public void SetLabel(string value)
        {
            EnsureHierarchy();
            if (labelText != null)
            {
                labelText.text = value ?? string.Empty;
            }
        }

        public void SetLabelColor(Color color)
        {
            labelColor = color;
            ApplyAppearance();
        }

        public void SetLabelFont(Font font)
        {
            if (font == null)
            {
                return;
            }

            EnsureHierarchy();
            if (labelText != null)
            {
                labelText.font = font;
            }
        }

        public void SetLabelStyle(int fontSize, FontStyle fontStyle, TextAnchor alignment = TextAnchor.MiddleCenter)
        {
            EnsureHierarchy();
            if (labelText == null)
            {
                return;
            }

            labelText.fontSize = Mathf.Max(1, fontSize);
            labelText.fontStyle = fontStyle;
            labelText.alignment = alignment;
        }

        public void SetPaperTextureStyle(float intensity, Vector2 tileSize)
        {
            paperTextureIntensity = Mathf.Clamp01(intensity);
            paperTextureTileSize = tileSize;
            ApplyAppearance();
        }

        public void SetContentPadding(Vector4 padding)
        {
            contentPadding = padding;
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void EnsureHierarchy()
        {
            backgroundImage = GetOrAddComponent<Image>(gameObject);
            buttonComponent = GetOrAddComponent<Button>(gameObject);
            GetOrAddComponent<LayoutElement>(gameObject);

            var label = EnsureChild(LabelNodeName, transform);
            labelText = GetOrAddComponent<Text>(label.gameObject);
            ApplyPadding(label);
            EnsureLabelDefaults();
        }

        private void ApplyAppearance()
        {
            if (backgroundImage == null || labelText == null || buttonComponent == null)
            {
                return;
            }

            ConfigureBackgroundImage(backgroundImage, normalSprite, backgroundColor);
            ConfigureButton(buttonComponent, backgroundImage, normalSprite, pressedSprite);

            backgroundImage.raycastTarget = true;

            EnsureLabelDefaults();
            labelText.color = labelColor;
            labelText.raycastTarget = false;
            ApplyPadding(labelText.rectTransform);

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

            var rectTransform = (RectTransform)transform;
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

            var roundedFont = UiFontProvider.GetRoundedUiFont();
            if (roundedFont != null && labelText.font != roundedFont)
            {
                labelText.font = roundedFont;
            }

            if (string.IsNullOrEmpty(labelText.text))
            {
                labelText.text = "Done";
            }

            if (labelText.fontSize <= 0)
            {
                labelText.fontSize = 28;
            }

            labelText.fontStyle = FontStyle.Bold;
            labelText.alignment = TextAnchor.MiddleCenter;
            labelText.horizontalOverflow = HorizontalWrapMode.Wrap;
            labelText.verticalOverflow = VerticalWrapMode.Truncate;
            labelText.supportRichText = false;
        }

        private static void ConfigureBackgroundImage(Image image, Sprite sprite, Color color)
        {
            image.sprite = sprite;
            image.color = color;
            image.type = sprite != null ? Image.Type.Tiled : Image.Type.Simple;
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

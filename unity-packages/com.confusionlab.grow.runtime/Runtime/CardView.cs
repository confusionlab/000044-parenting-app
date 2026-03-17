using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(RectTransform))]
    public sealed class CardView : MonoBehaviour
    {
        private const string ClipNodeName = "Clip";
        private const string BackgroundNodeName = "Background";
        private const string TextureNodeName = "PaperTexture";
        private const string ContentNodeName = "Content";
        private const string CardSurfaceShaderName = "UI/ConfusionLab/CardSurface";

        [Header("Art")]
        [SerializeField] private Sprite frameSprite;
        [SerializeField] private Texture paperTexture;
        [SerializeField] private Color backgroundColor = new Color(0.8803f, 0.82311f, 0.6997f, 1f);
        [SerializeField] [Range(0f, 1f)] private float paperTextureIntensity = 0.18f;
        [SerializeField] private Vector2 paperTextureTileSize = new Vector2(256f, 256f);

        [Header("Layout")]
        [SerializeField] private Vector4 contentPadding = new Vector4(28f, 28f, 28f, 28f);

        [Header("References")]
        [SerializeField] private Image clipMaskImage;
        [SerializeField] private Image backgroundImage;
        [SerializeField] private RawImage paperTextureImage;
        [SerializeField] private RectTransform contentRoot;

        private Material runtimeSurfaceMaterial;

        public RectTransform ContentRoot => contentRoot;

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

#if UNITY_EDITOR
        public void ConfigureAuthoringSurface(Sprite frame, Texture paper, float intensity, Vector2 tileSize)
        {
            frameSprite = frame;
            paperTexture = paper;
            paperTextureIntensity = Mathf.Clamp01(intensity);
            paperTextureTileSize = tileSize;
            EnsureHierarchy();
            ApplyAppearance();
        }
#endif

        public void SetBackgroundColor(Color color)
        {
            backgroundColor = color;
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
            var clip = EnsureChild(ClipNodeName, transform);
            clipMaskImage = GetOrAddComponent<Image>(clip.gameObject);
            var mask = GetOrAddComponent<Mask>(clip.gameObject);
            mask.showMaskGraphic = false;
            Stretch(clip);

            var background = EnsureChild(BackgroundNodeName, clip);
            backgroundImage = GetOrAddComponent<Image>(background.gameObject);
            Stretch(background);
            background.SetSiblingIndex(0);

            var texture = EnsureChild(TextureNodeName, clip);
            paperTextureImage = GetOrAddComponent<RawImage>(texture.gameObject);
            Stretch(texture);
            texture.SetSiblingIndex(1);

            contentRoot = EnsureChild(ContentNodeName, clip);
            ApplyPadding(contentRoot);
            contentRoot.SetSiblingIndex(2);
        }

        private void ResolveReferences()
        {
            if (clipMaskImage == null)
            {
                var clip = transform.Find(ClipNodeName);
                clipMaskImage = clip != null ? clip.GetComponent<Image>() : null;
            }

            if (backgroundImage == null)
            {
                var background = transform.Find(ClipNodeName + "/" + BackgroundNodeName);
                backgroundImage = background != null ? background.GetComponent<Image>() : null;
            }

            if (paperTextureImage == null)
            {
                var texture = transform.Find(ClipNodeName + "/" + TextureNodeName);
                paperTextureImage = texture != null ? texture.GetComponent<RawImage>() : null;
            }

            if (contentRoot == null)
            {
                contentRoot = transform.Find(ClipNodeName + "/" + ContentNodeName) as RectTransform;
            }
        }

        private void ApplyAppearance(bool mutateLayout = true)
        {
            if (clipMaskImage == null || backgroundImage == null || contentRoot == null)
            {
                return;
            }

            ConfigureMaskImage(clipMaskImage, frameSprite);
            ConfigureCardImage(backgroundImage, frameSprite, backgroundColor);

            clipMaskImage.raycastTarget = false;
            backgroundImage.raycastTarget = false;

            if (paperTextureImage != null)
            {
                paperTextureImage.raycastTarget = false;
                paperTextureImage.color = new Color(1f, 1f, 1f, 0f);
                paperTextureImage.enabled = false;
            }

            if (mutateLayout)
            {
                ApplyPadding(contentRoot);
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

        private static void ConfigureCardImage(Image image, Sprite sprite, Color color)
        {
            image.sprite = sprite;
            image.color = color;
            image.type = sprite != null ? Image.Type.Sliced : Image.Type.Simple;
            image.preserveAspect = false;
        }

        private static void ConfigureMaskImage(Image image, Sprite sprite)
        {
            image.sprite = sprite;
            image.color = Color.white;
            image.type = sprite != null ? Image.Type.Sliced : Image.Type.Simple;
            image.preserveAspect = false;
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

        private static void Stretch(RectTransform rectTransform)
        {
            rectTransform.anchorMin = Vector2.zero;
            rectTransform.anchorMax = Vector2.one;
            rectTransform.pivot = new Vector2(0.5f, 0.5f);
            rectTransform.offsetMin = Vector2.zero;
            rectTransform.offsetMax = Vector2.zero;
            rectTransform.anchoredPosition = Vector2.zero;
            rectTransform.localScale = Vector3.one;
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
                name = "CardSurface (Runtime)"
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

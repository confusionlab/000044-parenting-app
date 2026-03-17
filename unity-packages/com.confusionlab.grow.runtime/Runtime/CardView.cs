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

        [Header("Art")]
        [SerializeField] private Sprite frameSprite;
        [SerializeField] private Texture paperTexture;
        [SerializeField] private Color backgroundColor = Color.white;
        [SerializeField] [Range(0f, 1f)] private float paperTextureOpacity = 0.18f;
        [SerializeField] private Vector2 paperTextureTileSize = new Vector2(256f, 256f);

        [Header("Layout")]
        [SerializeField] private Vector4 contentPadding = new Vector4(28f, 28f, 28f, 28f);

        [Header("References")]
        [SerializeField] private Image clipMaskImage;
        [SerializeField] private Image backgroundImage;
        [SerializeField] private RawImage paperTextureImage;
        [SerializeField] private RectTransform contentRoot;

        public RectTransform ContentRoot => contentRoot;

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

        private void OnValidate()
        {
            EnsureHierarchy();
            ApplyAppearance();
        }

        private void OnRectTransformDimensionsChange()
        {
            UpdateTextureTiling();
        }

        public void SetArt(Sprite frame, Texture paper)
        {
            frameSprite = frame;
            paperTexture = paper;
            EnsureHierarchy();
            ApplyAppearance();
        }

        public void SetBackgroundColor(Color color)
        {
            backgroundColor = color;
            ApplyAppearance();
        }

        public void SetPaperTextureStyle(float opacity, Vector2 tileSize)
        {
            paperTextureOpacity = Mathf.Clamp01(opacity);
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

        private void ApplyAppearance()
        {
            if (clipMaskImage == null || backgroundImage == null || paperTextureImage == null || contentRoot == null)
            {
                return;
            }

            ConfigureSlicedImage(clipMaskImage, frameSprite, Color.white);
            ConfigureSlicedImage(backgroundImage, frameSprite, backgroundColor);

            clipMaskImage.raycastTarget = false;
            backgroundImage.raycastTarget = false;
            paperTextureImage.raycastTarget = false;

            paperTextureImage.texture = paperTexture;
            paperTextureImage.color = new Color(1f, 1f, 1f, paperTexture != null ? paperTextureOpacity : 0f);

            ApplyPadding(contentRoot);
            UpdateTextureTiling();
        }

        private void UpdateTextureTiling()
        {
            if (paperTextureImage == null)
            {
                return;
            }

            if (paperTexture == null)
            {
                paperTextureImage.uvRect = new Rect(0f, 0f, 1f, 1f);
                return;
            }

            var rectTransform = (RectTransform)transform;
            var tileWidth = Mathf.Max(1f, paperTextureTileSize.x);
            var tileHeight = Mathf.Max(1f, paperTextureTileSize.y);

            paperTextureImage.uvRect = new Rect(
                0f,
                0f,
                Mathf.Max(1f, rectTransform.rect.width) / tileWidth,
                Mathf.Max(1f, rectTransform.rect.height) / tileHeight);
        }

        private static void ConfigureSlicedImage(Image image, Sprite sprite, Color color)
        {
            image.sprite = sprite;
            image.color = color;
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
    }
}

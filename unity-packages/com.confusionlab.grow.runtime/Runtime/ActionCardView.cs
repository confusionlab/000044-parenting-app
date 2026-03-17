using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [ExecuteAlways]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(CardView))]
    public sealed class ActionCardView : MonoBehaviour
    {
        public const int GridColumnCount = 3;
        public const float GridGap = 80f;
        public const float CardHeightRatio = 1.12f;
        public const float EditorPreviewWidth = 312f;
        public const float EditorPreviewHeight = 384f;
        public const float DefaultButtonWidth = 224f;
        public const float DefaultButtonHeight = 112f;

        private const string TitleNodeName = "Title";
        private const string PointsNodeName = "Points";
        private const string ActionButtonNodeName = "ActionButton";
        private const int ActionButtonFontSize = 64;

        [SerializeField] private CardView cardView;
        [SerializeField] private Text titleText;
        [SerializeField] private Text pointsText;
        [SerializeField] private ButtonView actionButtonView;

        public CardView CardView => cardView;
        public Text TitleText => titleText;
        public Text PointsText => pointsText;
        public ButtonView ActionButtonView => actionButtonView;
        public Button ActionButton => actionButtonView != null ? actionButtonView.ButtonComponent : null;

        private void Reset()
        {
            ResolveReferences();
            ApplyDefaultFonts();
        }

        private void OnEnable()
        {
            ResolveReferences();
            ApplyDefaultFonts();
        }

        private void OnValidate()
        {
            ResolveReferences();
            ApplyDefaultFonts();
        }

        public void SetBackgroundColor(Color color)
        {
            if (cardView != null)
            {
                cardView.SetBackgroundColor(color);
            }
        }

        public void SetUiFont(Font font)
        {
            if (titleText != null)
            {
                titleText.fontStyle = FontStyle.Bold;
            }

            if (font == null)
            {
                if (actionButtonView != null)
                {
                    actionButtonView.SetLabelStyle(ActionButtonFontSize, FontStyle.Bold, TextAnchor.MiddleCenter);
                }
                return;
            }

            if (titleText != null)
            {
                titleText.font = font;
            }

            if (pointsText != null)
            {
                pointsText.font = font;
            }

            if (actionButtonView != null)
            {
                actionButtonView.SetLabelFont(font);
                actionButtonView.SetLabelStyle(ActionButtonFontSize, FontStyle.Bold, TextAnchor.MiddleCenter);
            }
        }

        public void SetContent(string title, string points)
        {
            if (titleText != null)
            {
                titleText.text = title ?? string.Empty;
            }

            if (pointsText != null)
            {
                pointsText.text = points ?? string.Empty;
            }
        }

        public void SetButtonVisuals(string label, Color backgroundColor, Color labelColor, bool isInteractable)
        {
            if (actionButtonView == null)
            {
                return;
            }

            actionButtonView.SetBackgroundColor(backgroundColor);
            actionButtonView.SetLabelColor(labelColor);
            actionButtonView.SetLabel(label);
            actionButtonView.ButtonComponent.interactable = isInteractable;
        }

        public void SetButtonSize(Vector2 size)
        {
            if (actionButtonView == null)
            {
                return;
            }

            var rect = actionButtonView.GetComponent<RectTransform>();
            rect.sizeDelta = size;

            var layout = actionButtonView.GetComponent<LayoutElement>();
            if (layout != null)
            {
                layout.minWidth = size.x;
                layout.preferredWidth = size.x;
                layout.minHeight = size.y;
                layout.preferredHeight = size.y;
                layout.flexibleWidth = 0f;
                layout.flexibleHeight = 0f;
            }
        }

        public static Vector2 ComputeGridCardSize(float availableWidth)
        {
            var usableWidth = Mathf.Max(1f, availableWidth - (GridGap * (GridColumnCount - 1)));
            var cardWidth = Mathf.Floor(usableWidth / GridColumnCount);
            var cardHeight = Mathf.Round(cardWidth * CardHeightRatio);
            return new Vector2(cardWidth, cardHeight);
        }

        public static Vector2 ComputeButtonSize(float cardWidth)
        {
            var buttonWidth = Mathf.Clamp(cardWidth - 80f, 160f, DefaultButtonWidth);
            return new Vector2(buttonWidth, DefaultButtonHeight);
        }

        private void ResolveReferences()
        {
            cardView = GetComponent<CardView>();

            if (cardView == null)
            {
                return;
            }

            var content = cardView.ContentRoot;
            if (content == null)
            {
                return;
            }

            if (titleText == null)
            {
                var title = FindDescendant(content, TitleNodeName);
                titleText = title != null ? title.GetComponent<Text>() : null;
            }

            if (pointsText == null)
            {
                var points = FindDescendant(content, PointsNodeName);
                pointsText = points != null ? points.GetComponent<Text>() : null;
            }

            if (actionButtonView == null)
            {
                var actionButton = FindDescendant(content, ActionButtonNodeName);
                actionButtonView = actionButton != null ? actionButton.GetComponent<ButtonView>() : null;
            }
        }

        private void ApplyDefaultFonts()
        {
            var font = UiFontProvider.GetRoundedUiFont();
            if (titleText != null)
            {
                titleText.fontStyle = FontStyle.Bold;
            }

            if (actionButtonView != null)
            {
                actionButtonView.SetLabelStyle(ActionButtonFontSize, FontStyle.Bold, TextAnchor.MiddleCenter);
                if (font != null)
                {
                    actionButtonView.SetLabelFont(font);
                }
            }

            if (font == null)
            {
                return;
            }

            if (titleText != null)
            {
                titleText.font = font;
            }

            if (pointsText != null)
            {
                pointsText.font = font;
            }
        }

        private static Transform FindDescendant(Transform root, string childName)
        {
            if (root == null)
            {
                return null;
            }

            for (var index = 0; index < root.childCount; index += 1)
            {
                var child = root.GetChild(index);
                if (string.Equals(child.name, childName, System.StringComparison.Ordinal))
                {
                    return child;
                }

                var nested = FindDescendant(child, childName);
                if (nested != null)
                {
                    return nested;
                }
            }

            return null;
        }
    }
}

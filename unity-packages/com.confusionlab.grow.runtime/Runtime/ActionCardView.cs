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
        public const float GridGap = 40f;
        public const float CardHeightRatio = 447f / 375.33334f;
        public const float EditorPreviewWidth = 375.33334f;
        public const float EditorPreviewHeight = 447f;
        public const float DefaultButtonWidth = 176f;
        public const float DefaultButtonHeight = 70f;

        private const string TitleNodeName = "Title";
        private const string PointsNodeName = "Points";
        private const string ActionButtonNodeName = "ActionButton";
        private const int ActionButtonFontSize = 32;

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

        public void ApplyTypography()
        {
            if (titleText != null)
            {
                UiFontProvider.ApplyFont(titleText, FontStyle.Bold);
            }

            if (pointsText != null)
            {
                UiFontProvider.ApplyFont(pointsText, FontStyle.Normal);
            }

            if (actionButtonView != null && actionButtonView.LabelText != null)
            {
                var label = actionButtonView.LabelText;
                label.fontSize = ActionButtonFontSize;
                label.alignment = TextAnchor.MiddleCenter;
                UiFontProvider.ApplyFont(label, FontStyle.Bold);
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

            actionButtonView.SetColors(backgroundColor, labelColor);
            actionButtonView.SetLabel(label);
            actionButtonView.SetInteractable(isInteractable);
        }

        public void SetButtonSize(Vector2 size)
        {
            if (actionButtonView == null)
            {
                return;
            }

            actionButtonView.SetPreferredSize(size);
        }

        public static Vector2 ComputeGridCardSize(float availableWidth)
        {
            var usableWidth = Mathf.Max(1f, availableWidth - (GridGap * (GridColumnCount - 1)));
            var cardWidth = usableWidth / GridColumnCount;
            var cardHeight = Mathf.Round(cardWidth * CardHeightRatio);
            return new Vector2(cardWidth, cardHeight);
        }

        public static Vector2 ComputeButtonSize(float cardWidth)
        {
            var buttonWidth = Mathf.Min(DefaultButtonWidth, Mathf.Max(144f, cardWidth - 32f));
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
            ApplyTypography();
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

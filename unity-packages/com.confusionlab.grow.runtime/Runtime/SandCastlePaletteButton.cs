using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Button))]
    public sealed class SandCastlePaletteButton : MonoBehaviour
    {
        [SerializeField] private string pieceId = string.Empty;
        [SerializeField] private Button button;
        [SerializeField] private Image background;
        [SerializeField] private Text label;
        [SerializeField] private Color normalColor = new Color(1f, 0.95f, 0.8f, 1f);
        [SerializeField] private Color selectedColor = new Color(1f, 0.82f, 0.45f, 1f);

        private SandCastleBuilderController builderController;

        public string PieceId => pieceId;

        public void Configure(
            string nextPieceId,
            Button nextButton,
            Image nextBackground,
            Text nextLabel,
            Color nextNormalColor,
            Color nextSelectedColor)
        {
            pieceId = nextPieceId ?? string.Empty;
            button = nextButton;
            background = nextBackground;
            label = nextLabel;
            normalColor = nextNormalColor;
            selectedColor = nextSelectedColor;
        }

        public void Bind(SandCastleBuilderController nextBuilderController)
        {
            builderController = nextBuilderController;
            button ??= GetComponent<Button>();
            if (button == null)
            {
                return;
            }

            button.onClick.RemoveListener(HandleClicked);
            button.onClick.AddListener(HandleClicked);
        }

        public void SetSelected(bool isSelected)
        {
            if (background != null)
            {
                background.color = isSelected ? selectedColor : normalColor;
            }
        }

        private void OnDisable()
        {
            if (button != null)
            {
                button.onClick.RemoveListener(HandleClicked);
            }
        }

        private void HandleClicked()
        {
            builderController?.SelectPiece(pieceId);
        }
    }
}

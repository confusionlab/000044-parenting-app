using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class SandCastleGridCell : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private Vector2Int coordinates;
        [SerializeField] private Transform pieceAnchor;
        [SerializeField] private Renderer tileRenderer;

        private SandCastleBuilderController builderController;

        public Vector2Int Coordinates => coordinates;
        public Transform PieceAnchor => pieceAnchor != null ? pieceAnchor : transform;
        public Renderer TileRenderer => tileRenderer;

        private void OnEnable()
        {
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
        }

        public void Configure(int x, int y, Transform nextPieceAnchor, Renderer nextTileRenderer)
        {
            coordinates = new Vector2Int(x, y);
            pieceAnchor = nextPieceAnchor;
            tileRenderer = nextTileRenderer;
        }

        public void Bind(SandCastleBuilderController nextBuilderController)
        {
            builderController = nextBuilderController;
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            builderController?.HandleGridCellTapped(this);
        }
    }
}

using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class SandCastleBuilderController : MonoBehaviour
    {
        [Serializable]
        public sealed class PieceDefinition
        {
            public string PieceId = string.Empty;
            public string DisplayName = string.Empty;
            public GameObject Prefab;
        }

        private sealed class PlacedPiece
        {
            public string PieceId = string.Empty;
            public GameObject Instance;
        }

        [SerializeField] private MiniGameStateStore stateStore;
        [SerializeField] private Transform piecesRoot;
        [SerializeField] private PieceDefinition[] pieceDefinitions = Array.Empty<PieceDefinition>();
        [SerializeField] private SandCastleGridCell[] gridCells = Array.Empty<SandCastleGridCell>();
        [SerializeField] private SandCastlePaletteButton[] paletteButtons = Array.Empty<SandCastlePaletteButton>();
        [SerializeField] private Text selectedPieceLabel;
        [SerializeField] private Text statusLabel;
        [SerializeField] private Button clearButton;
        [SerializeField] private string selectedPieceKey = "selectedPieceId";
        [SerializeField] private string placementsKey = "placements";

        private readonly Dictionary<string, PieceDefinition> pieceById = new Dictionary<string, PieceDefinition>();
        private readonly Dictionary<string, SandCastleGridCell> cellByKey = new Dictionary<string, SandCastleGridCell>();
        private readonly Dictionary<string, PlacedPiece> placedPieceByKey = new Dictionary<string, PlacedPiece>();

        private string selectedPieceId = string.Empty;

        private void Awake()
        {
            CacheDefinitions();
        }

        private void OnEnable()
        {
            if (clearButton != null)
            {
                clearButton.onClick.RemoveListener(ClearBoard);
                clearButton.onClick.AddListener(ClearBoard);
            }
        }

        private void Start()
        {
            CacheDefinitions();
            BindInputs();
            LoadState();
            RefreshPaletteSelection();
            RefreshLabels();
        }

        private void OnDisable()
        {
            if (clearButton != null)
            {
                clearButton.onClick.RemoveListener(ClearBoard);
            }
        }

        public void SelectPiece(string pieceId)
        {
            if (string.IsNullOrWhiteSpace(pieceId) || !pieceById.ContainsKey(pieceId))
            {
                return;
            }

            selectedPieceId = pieceId.Trim();
            PersistState();
            RefreshPaletteSelection();
            RefreshLabels();
        }

        public void HandleGridCellTapped(SandCastleGridCell cell)
        {
            if (cell == null || string.IsNullOrWhiteSpace(selectedPieceId))
            {
                return;
            }

            var cellKey = BuildCellKey(cell.Coordinates);
            if (placedPieceByKey.TryGetValue(cellKey, out var existingPiece) &&
                string.Equals(existingPiece.PieceId, selectedPieceId, StringComparison.Ordinal))
            {
                RemovePiece(cellKey);
                if (statusLabel != null)
                {
                    statusLabel.text = "Piece removed.";
                }
                PersistState();
                return;
            }

            PlacePiece(cell, selectedPieceId);
            if (statusLabel != null)
            {
                statusLabel.text = "Castle saved.";
            }
            PersistState();
        }

        public void ClearBoard()
        {
            foreach (var entry in placedPieceByKey.Values)
            {
                if (entry?.Instance != null)
                {
                    Destroy(entry.Instance);
                }
            }

            placedPieceByKey.Clear();
            if (statusLabel != null)
            {
                statusLabel.text = "Board cleared.";
            }
            PersistState();
        }

        private void CacheDefinitions()
        {
            pieceById.Clear();
            cellByKey.Clear();

            foreach (var definition in pieceDefinitions ?? Array.Empty<PieceDefinition>())
            {
                if (definition == null || string.IsNullOrWhiteSpace(definition.PieceId) || definition.Prefab == null)
                {
                    continue;
                }

                pieceById[definition.PieceId.Trim()] = definition;
            }

            foreach (var gridCell in gridCells ?? Array.Empty<SandCastleGridCell>())
            {
                if (gridCell == null)
                {
                    continue;
                }

                cellByKey[BuildCellKey(gridCell.Coordinates)] = gridCell;
            }
        }

        private void BindInputs()
        {
            foreach (var gridCell in gridCells ?? Array.Empty<SandCastleGridCell>())
            {
                gridCell?.Bind(this);
            }

            foreach (var paletteButton in paletteButtons ?? Array.Empty<SandCastlePaletteButton>())
            {
                paletteButton?.Bind(this);
            }
        }

        private void LoadState()
        {
            if (stateStore == null)
            {
                selectedPieceId = pieceById.Count > 0 ? pieceById.Keys.First() : string.Empty;
                return;
            }

            selectedPieceId = stateStore.GetString(selectedPieceKey, string.Empty);
            if (string.IsNullOrWhiteSpace(selectedPieceId) || !pieceById.ContainsKey(selectedPieceId))
            {
                selectedPieceId = pieceById.Count > 0 ? pieceById.Keys.First() : string.Empty;
            }

            var state = stateStore.GetStateOrEmpty();
            if (!state.TryGetValue(placementsKey, out var placementsToken) || placementsToken is not JArray placementsArray)
            {
                return;
            }

            foreach (var placementObject in placementsArray.OfType<JObject>())
            {
                var x = placementObject.Value<int?>("x");
                var y = placementObject.Value<int?>("y");
                var pieceId = placementObject.Value<string>("pieceId");
                if (x == null || y == null || string.IsNullOrWhiteSpace(pieceId))
                {
                    continue;
                }

                var cellKey = BuildCellKey(new Vector2Int(x.Value, y.Value));
                if (!cellByKey.TryGetValue(cellKey, out var cell))
                {
                    continue;
                }

                PlacePiece(cell, pieceId.Trim(), persistAfterPlacement: false);
            }
        }

        private void PersistState()
        {
            if (stateStore == null)
            {
                return;
            }

            var placements = new JArray(
                placedPieceByKey
                    .OrderBy((entry) => entry.Key, StringComparer.Ordinal)
                    .Select((entry) =>
                    {
                        var coordinates = ParseCellKey(entry.Key);
                        return new JObject
                        {
                            ["x"] = coordinates.x,
                            ["y"] = coordinates.y,
                            ["pieceId"] = entry.Value.PieceId,
                        };
                    })
            );

            var nextState = new JObject
            {
                [selectedPieceKey] = selectedPieceId,
                [placementsKey] = placements,
            };

            stateStore.SaveState(nextState);
            RefreshLabels();
        }

        private void RefreshPaletteSelection()
        {
            foreach (var paletteButton in paletteButtons ?? Array.Empty<SandCastlePaletteButton>())
            {
                if (paletteButton == null)
                {
                    continue;
                }

                paletteButton.SetSelected(string.Equals(paletteButton.PieceId, selectedPieceId, StringComparison.Ordinal));
            }
        }

        private void RefreshLabels()
        {
            if (selectedPieceLabel != null)
            {
                selectedPieceLabel.text = string.IsNullOrWhiteSpace(selectedPieceId) || !pieceById.TryGetValue(selectedPieceId, out var selectedPiece)
                    ? "Pick a shape."
                    : "Selected: " + (string.IsNullOrWhiteSpace(selectedPiece.DisplayName) ? selectedPiece.PieceId : selectedPiece.DisplayName);
            }

            if (statusLabel != null && string.IsNullOrWhiteSpace(statusLabel.text))
            {
                statusLabel.text = "Tap a tile to build.";
            }
        }

        private void PlacePiece(SandCastleGridCell cell, string pieceId, bool persistAfterPlacement = true)
        {
            if (cell == null || string.IsNullOrWhiteSpace(pieceId) || !pieceById.TryGetValue(pieceId.Trim(), out var definition))
            {
                return;
            }

            var cellKey = BuildCellKey(cell.Coordinates);
            RemovePiece(cellKey);

            var pieceInstance = Instantiate(
                definition.Prefab,
                cell.PieceAnchor.position,
                cell.PieceAnchor.rotation,
                piecesRoot != null ? piecesRoot : transform
            );
            pieceInstance.name = $"Placed_{pieceId}_{cell.Coordinates.x}_{cell.Coordinates.y}";

            placedPieceByKey[cellKey] = new PlacedPiece
            {
                PieceId = pieceId.Trim(),
                Instance = pieceInstance,
            };

            if (persistAfterPlacement)
            {
                PersistState();
            }
        }

        private void RemovePiece(string cellKey)
        {
            if (!placedPieceByKey.TryGetValue(cellKey, out var existingPiece))
            {
                return;
            }

            if (existingPiece?.Instance != null)
            {
                Destroy(existingPiece.Instance);
            }

            placedPieceByKey.Remove(cellKey);
        }

        private static string BuildCellKey(Vector2Int coordinates)
        {
            return coordinates.x + "," + coordinates.y;
        }

        private static Vector2Int ParseCellKey(string key)
        {
            if (string.IsNullOrWhiteSpace(key))
            {
                return Vector2Int.zero;
            }

            var parts = key.Split(',');
            if (parts.Length != 2)
            {
                return Vector2Int.zero;
            }

            return new Vector2Int(
                int.TryParse(parts[0], out var x) ? x : 0,
                int.TryParse(parts[1], out var y) ? y : 0
            );
        }
    }
}

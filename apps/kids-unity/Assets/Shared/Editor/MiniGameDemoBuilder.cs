using System.Collections.Generic;
using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

namespace ConfusionLab.Grow.Editor
{
    public static class MiniGameDemoBuilder
    {
        private const string BootstrapScenePath = "Assets/Shared/Scenes/Bootstrap.unity";
        private const string BeachScenePath = "Assets/Worlds/Beach/Scenes/Beach.unity";
        private const string ToyBoxScenePath = "Assets/Worlds/ToyBox/Scenes/ToyBoxDemo.unity";
        private const string BirdFlightScenePath = "Assets/MiniGames/BirdFlight/Scenes/BirdFlight.unity";
        private const string SandCastleScenePath = "Assets/MiniGames/SandCastleBuilder/Scenes/SandCastleBuilder.unity";
        private const string BeachMaterialRoot = "Assets/Worlds/Beach/Materials";
        private const string BirdFlightMaterialRoot = "Assets/MiniGames/BirdFlight/Materials";
        private const string BirdFlightDataRoot = "Assets/MiniGames/BirdFlight/Data";
        private const string BirdFlightPrefabRoot = "Assets/MiniGames/BirdFlight/Prefabs";
        private const string BirdFlightLevelPrefabRoot = "Assets/MiniGames/BirdFlight/Prefabs/Levels";
        private const string BirdFlightLevelCatalogPath = "Assets/MiniGames/BirdFlight/Data/BirdFlightLevelCatalog.asset";
        private const string SandCastleMaterialRoot = "Assets/MiniGames/SandCastleBuilder/Materials";
        private const string SandCastlePrefabRoot = "Assets/MiniGames/SandCastleBuilder/Prefabs";
        private const string RegularFontPath = "Assets/Shared/Fonts/Nunito-Regular.ttf";
        private const string BoldFontPath = "Assets/Shared/Fonts/Nunito-ExtraBold.ttf";

        private sealed class MaterialSet
        {
            public Material Sky;
            public Material Water;
            public Material Sand;
            public Material ShellAccent;
            public Material BirdAccent;
            public Material CastleAccent;
            public Material Obstacle;
            public Material Goal;
            public Material BoardTile;
            public Material BoardTileAlt;
        }

        [MenuItem("Grow/Rebuild Mini Game Demo")]
        public static void RebuildMiniGameDemo()
        {
            EnsureFolder("Assets/Shared");
            EnsureFolder("Assets/Shared/Fonts");
            EnsureFolder("Assets/Shared/Scenes");
            EnsureFolder("Assets/Worlds");
            EnsureFolder("Assets/Worlds/Beach");
            EnsureFolder("Assets/Worlds/Beach/Materials");
            EnsureFolder("Assets/Worlds/Beach/Scenes");
            EnsureFolder("Assets/Worlds/ToyBox");
            EnsureFolder("Assets/Worlds/ToyBox/Scenes");
            EnsureFolder("Assets/MiniGames");
            EnsureFolder("Assets/MiniGames/BirdFlight");
            EnsureFolder(BirdFlightDataRoot);
            EnsureFolder("Assets/MiniGames/BirdFlight/Materials");
            EnsureFolder(BirdFlightPrefabRoot);
            EnsureFolder(BirdFlightLevelPrefabRoot);
            EnsureFolder("Assets/MiniGames/BirdFlight/Scenes");
            EnsureFolder("Assets/MiniGames/SandCastleBuilder");
            EnsureFolder("Assets/MiniGames/SandCastleBuilder/Materials");
            EnsureFolder("Assets/MiniGames/SandCastleBuilder/Prefabs");
            EnsureFolder("Assets/MiniGames/SandCastleBuilder/Scenes");

            var fonts = LoadFonts();
            var materials = CreateMaterials();
            var birdLevelCatalog = CreateBirdFlightLevelCatalog(materials);
            var prefabs = CreateSandCastlePiecePrefabs(materials);

            BuildBeachScene(fonts.boldFont, materials);
            BuildBirdFlightScene(fonts.regularFont, fonts.boldFont, materials, birdLevelCatalog);
            BuildSandCastleScene(fonts.regularFont, fonts.boldFont, materials, prefabs);
            UpdateBootstrapScene();
            UpdateBuildSettings();

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("Rebuilt beach mini-game demo scenes and prefabs.");
        }

        private static void BuildBeachScene(Font titleFont, MaterialSet materials)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var mainCamera = CreateOrthographicCamera("Main Camera", new Vector3(0f, -0.4f, -10f), 6.5f, new Color(0.68f, 0.88f, 0.96f));
            ConfigureCameraFollow(
                mainCamera.gameObject.AddComponent<CameraFollow2D>(),
                mainCamera,
                new Vector2(3.4f, 1.8f),
                0.22f,
                24f,
                true,
                new Vector2(-5.4f, 5.4f),
                true,
                new Vector2(-1.6f, 1.2f)
            );

            var environmentRoot = new GameObject("BeachEnvironment").transform;
            CreateQuad("Sky", environmentRoot, new Vector3(0f, 1.3f, 8f), new Vector3(28f, 15f, 1f), materials.Sky, false);
            CreateQuad("Water", environmentRoot, new Vector3(0f, -0.1f, 7.5f), new Vector3(28f, 8f, 1f), materials.Water, false);
            var sand = CreateQuad("Sand", environmentRoot, new Vector3(0f, -4f, 7f), new Vector3(28f, 8f, 1f), materials.Sand, true);
            sand.AddComponent<TapToMoveSurface>();
            CreateQuad("Sun", environmentRoot, new Vector3(8.5f, 4.4f, 5f), new Vector3(1.6f, 1.6f, 1f), materials.ShellAccent, false);

            var birdPortal = CreateCapsule("BirdFlightPortal", environmentRoot, new Vector3(-4.6f, -1.6f, 0f), new Vector3(2.4f, 3.2f, 1f), materials.BirdAccent, true);
            var birdMarker = CreateQuad("BirdMarker", birdPortal.transform, new Vector3(0f, 1.15f, -0.1f), new Vector3(1.05f, 0.72f, 1f), materials.ShellAccent, false);
            birdMarker.transform.localRotation = Quaternion.Euler(0f, 0f, -16f);
            CreateQuad("BirdWing", birdPortal.transform, new Vector3(0.18f, 1.04f, -0.2f), new Vector3(0.64f, 0.4f, 1f), materials.BirdAccent, false);
            AddWorldLabel(birdPortal.transform, "BirdLabel", "Bird Flight", titleFont, new Vector3(0f, -2.2f, -0.2f), new Color(0.17f, 0.24f, 0.32f), 56, 0.11f);
            var birdPortalComponent = birdPortal.AddComponent<MiniGameScenePortal>();
            birdPortalComponent.Configure("bird_flight", "BirdFlight", "Beach", "beach_bird_portal");

            var castlePortal = CreateCube("SandCastlePortal", environmentRoot, new Vector3(4.8f, -1.8f, 0f), new Vector3(2.8f, 2.7f, 1f), materials.CastleAccent, true);
            CreateQuad("CastleTowerLeft", castlePortal.transform, new Vector3(-0.58f, 1.15f, -0.1f), new Vector3(0.5f, 0.95f, 1f), materials.ShellAccent, false);
            CreateQuad("CastleTowerRight", castlePortal.transform, new Vector3(0.58f, 1.15f, -0.1f), new Vector3(0.5f, 0.95f, 1f), materials.ShellAccent, false);
            CreateQuad("CastleGate", castlePortal.transform, new Vector3(0f, 0.25f, -0.1f), new Vector3(0.72f, 1.1f, 1f), materials.ShellAccent, false);
            AddWorldLabel(castlePortal.transform, "CastleLabel", "Sand Castle", titleFont, new Vector3(0f, -2f, -0.2f), new Color(0.17f, 0.24f, 0.32f), 56, 0.11f);
            var castlePortalComponent = castlePortal.AddComponent<MiniGameScenePortal>();
            castlePortalComponent.Configure("sand_castle_builder", "SandCastleBuilder", "Beach", "beach_castle_portal");

            CreateQuad("ShellLeft", environmentRoot, new Vector3(-8.2f, -4f, 1f), new Vector3(0.7f, 0.36f, 1f), materials.ShellAccent, false);
            CreateQuad("ShellRight", environmentRoot, new Vector3(8.2f, -3.9f, 1f), new Vector3(0.58f, 0.32f, 1f), materials.ShellAccent, false);

            CreateCharacterSpawnPoint(
                "CharacterSpawnPoint",
                new Vector3(0f, -2.35f, 0f),
                "beach",
                "characterPosition",
                new Vector2(-8.8f, 8.8f),
                new Vector2(-3.9f, -0.8f)
            );

            SaveScene(scene, BeachScenePath);
        }

        private static void BuildBirdFlightScene(
            Font regularFont,
            Font titleFont,
            MaterialSet materials,
            BirdFlightLevelCatalog levelCatalog)
        {
            if (File.Exists(Path.Combine(Directory.GetCurrentDirectory(), BirdFlightScenePath)))
            {
                return;
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            CreateOrthographicCamera("Main Camera", new Vector3(0f, 0f, -10f), 5.4f, new Color(0.68f, 0.88f, 0.96f));

            var environmentRoot = new GameObject("BirdFlightEnvironment").transform;
            CreateQuad("Sky", environmentRoot, new Vector3(0f, 0f, 8f), new Vector3(24f, 12f, 1f), materials.Sky, false);
            CreateQuad("Sea", environmentRoot, new Vector3(0f, -4.8f, 7f), new Vector3(24f, 2.8f, 1f), materials.Water, false);
            CreateQuad("Dune", environmentRoot, new Vector3(0f, -5.7f, 6.5f), new Vector3(24f, 2.8f, 1f), materials.Sand, false);

            var gameRoot = new GameObject("BirdFlightGame");
            var stateStore = gameRoot.AddComponent<MiniGameStateStore>();
            stateStore.ConfigureMiniGameId("bird_flight");
            var controller = gameRoot.AddComponent<BirdFlightGameController>();

            var player = CreateQuad("Bird", gameRoot.transform, new Vector3(-7.5f, 0.2f, 0f), new Vector3(0.92f, 0.62f, 1f), materials.BirdAccent, false);
            CreateQuad("Wing", player.transform, new Vector3(-0.08f, 0f, -0.1f), new Vector3(0.54f, 0.34f, 1f), materials.ShellAccent, false).transform.localRotation = Quaternion.Euler(0f, 0f, -18f);
            CreateQuad("Beak", player.transform, new Vector3(0.44f, 0.04f, -0.1f), new Vector3(0.2f, 0.12f, 1f), materials.Goal, false);

            player.AddComponent<CircleCollider2D>().radius = 0.48f;
            var birdBody = player.AddComponent<Rigidbody2D>();
            birdBody.gravityScale = 1.5f;
            birdBody.freezeRotation = true;
            birdBody.collisionDetectionMode = CollisionDetectionMode2D.Continuous;
            var playerComponent = player.AddComponent<BirdFlightPlayer>();
            playerComponent.Bind(controller);

            var levelRoot = new GameObject("LevelRoot").transform;
            levelRoot.SetParent(gameRoot.transform, false);

            var canvas = CreateCanvas("BirdFlightCanvas");
            CreatePanel(canvas.transform, "TopStripe", new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -48f), new Vector2(0f, 100f), new Color(1f, 0.95f, 0.84f, 0.92f));
            CreateText(canvas.transform, "Title", "Bird Flight", titleFont, 42, new Color(0.14f, 0.24f, 0.33f), TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -16f), new Vector2(520f, 54f));
            var levelLabel = CreateText(canvas.transform, "LevelLabel", "Level", regularFont, 26, new Color(0.18f, 0.27f, 0.36f), TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -60f), new Vector2(520f, 36f));
            var hintLabel = CreateText(canvas.transform, "HintLabel", "Hint", regularFont, 22, new Color(0.27f, 0.33f, 0.39f), TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -92f), new Vector2(620f, 34f));
            var statusLabel = CreateText(canvas.transform, "StatusLabel", "Tap to flap.", regularFont, 28, Color.white, TextAnchor.LowerCenter, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(0f, 28f), new Vector2(420f, 36f));

            var resetButton = CreateButton(canvas.transform, "ResetButton", "Reset", titleFont, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(90f, -26f), new Vector2(132f, 52f), new Color(0.98f, 0.74f, 0.39f), new Color(0.17f, 0.17f, 0.17f));
            var backButton = CreateButton(canvas.transform, "BackButton", "Beach", titleFont, new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(-90f, -26f), new Vector2(140f, 52f), new Color(0.59f, 0.82f, 0.63f), new Color(0.17f, 0.17f, 0.17f));
            backButton.gameObject.AddComponent<MiniGameReturnButton>().Configure("Beach");

            ApplyBirdControllerConfiguration(
                controller,
                stateStore,
                playerComponent,
                levelCatalog,
                levelRoot,
                levelLabel,
                hintLabel,
                statusLabel,
                resetButton
            );

            SaveScene(scene, BirdFlightScenePath);
        }

        private static void BuildSandCastleScene(Font regularFont, Font titleFont, MaterialSet materials, Dictionary<string, GameObject> prefabs)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            CreateOrthographicCamera("Main Camera", new Vector3(0f, 0f, -10f), 6.5f, new Color(0.68f, 0.88f, 0.96f));

            var environmentRoot = new GameObject("SandCastleEnvironment").transform;
            CreateQuad("Sky", environmentRoot, new Vector3(0f, 0f, 8f), new Vector3(24f, 14f, 1f), materials.Sky, false);
            CreateQuad("Sea", environmentRoot, new Vector3(0f, -2.4f, 7f), new Vector3(24f, 5f, 1f), materials.Water, false);
            CreateQuad("Beach", environmentRoot, new Vector3(0f, -4.8f, 6.8f), new Vector3(24f, 4.5f, 1f), materials.Sand, false);

            var gameRoot = new GameObject("SandCastleBuilder");
            var stateStore = gameRoot.AddComponent<MiniGameStateStore>();
            stateStore.ConfigureMiniGameId("sand_castle_builder");
            var controller = gameRoot.AddComponent<SandCastleBuilderController>();
            var piecesRoot = new GameObject("PlacedPieces").transform;
            piecesRoot.SetParent(gameRoot.transform, false);

            var gridRoot = new GameObject("Grid").transform;
            gridRoot.SetParent(gameRoot.transform, false);

            var gridCells = new List<SandCastleGridCell>();
            const int columns = 7;
            const int rows = 4;
            const float cellSize = 1.45f;
            const float startX = -4.35f;
            const float startY = -2.6f;

            for (var row = 0; row < rows; row += 1)
            {
                for (var column = 0; column < columns; column += 1)
                {
                    var tileMaterial = (row + column) % 2 == 0 ? materials.BoardTile : materials.BoardTileAlt;
                    var tile = CreateCube(
                        $"Cell_{column}_{row}",
                        gridRoot,
                        new Vector3(startX + column * cellSize, startY + row * cellSize, 0f),
                        new Vector3(1.25f, 1.25f, 1f),
                        tileMaterial,
                        true
                    );
                    tile.GetComponent<Collider>().isTrigger = false;

                    var anchor = new GameObject("PieceAnchor").transform;
                    anchor.SetParent(tile.transform, false);
                    anchor.localPosition = new Vector3(0f, 0f, -0.1f);

                    var gridCell = tile.AddComponent<SandCastleGridCell>();
                    gridCell.Configure(column, row, anchor, tile.GetComponent<Renderer>());
                    gridCells.Add(gridCell);
                }
            }

            var canvas = CreateCanvas("SandCastleCanvas");
            CreatePanel(canvas.transform, "TopStripe", new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -48f), new Vector2(0f, 104f), new Color(1f, 0.95f, 0.84f, 0.92f));
            CreateText(canvas.transform, "Title", "Sand Castle", titleFont, 42, new Color(0.14f, 0.24f, 0.33f), TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -16f), new Vector2(520f, 54f));
            var selectedPieceLabel = CreateText(canvas.transform, "SelectedLabel", "Selected: Mound", regularFont, 24, new Color(0.18f, 0.27f, 0.36f), TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -62f), new Vector2(520f, 32f));
            var statusLabel = CreateText(canvas.transform, "StatusLabel", "Tap a tile to build.", regularFont, 26, Color.white, TextAnchor.LowerCenter, new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(0.5f, 0f), new Vector2(0f, 28f), new Vector2(520f, 36f));

            var backButton = CreateButton(canvas.transform, "BackButton", "Beach", titleFont, new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(1f, 1f), new Vector2(-90f, -26f), new Vector2(140f, 52f), new Color(0.59f, 0.82f, 0.63f), new Color(0.17f, 0.17f, 0.17f));
            backButton.gameObject.AddComponent<MiniGameReturnButton>().Configure("Beach");
            var clearButton = CreateButton(canvas.transform, "ClearButton", "Clear", titleFont, new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(0f, 1f), new Vector2(90f, -26f), new Vector2(132f, 52f), new Color(0.98f, 0.74f, 0.39f), new Color(0.17f, 0.17f, 0.17f));

            var paletteButtons = new List<SandCastlePaletteButton>();
            var paletteStartX = -220f;
            var paletteButtonWidth = 140f;
            var paletteButtonGap = 18f;
            var paletteNames = new[]
            {
                new[] { "mound", "Mound" },
                new[] { "tower", "Tower" },
                new[] { "wall", "Wall" },
            };

            for (var index = 0; index < paletteNames.Length; index += 1)
            {
                var paletteButton = CreateButton(
                    canvas.transform,
                    "PaletteButton_" + paletteNames[index][0],
                    paletteNames[index][1],
                    titleFont,
                    new Vector2(0.5f, 0f),
                    new Vector2(0.5f, 0f),
                    new Vector2(0.5f, 0f),
                    new Vector2(paletteStartX + index * (paletteButtonWidth + paletteButtonGap), 86f),
                    new Vector2(paletteButtonWidth, 56f),
                    new Color(1f, 0.95f, 0.8f),
                    new Color(0.17f, 0.17f, 0.17f)
                );

                var paletteComponent = paletteButton.gameObject.AddComponent<SandCastlePaletteButton>();
                paletteComponent.Configure(
                    paletteNames[index][0],
                    paletteButton,
                    paletteButton.GetComponent<Image>(),
                    paletteButton.GetComponentInChildren<Text>(),
                    new Color(1f, 0.95f, 0.8f),
                    new Color(1f, 0.82f, 0.45f)
                );
                paletteButtons.Add(paletteComponent);
            }

            ApplySandCastleControllerConfiguration(
                controller,
                stateStore,
                piecesRoot,
                prefabs,
                gridCells.ToArray(),
                paletteButtons.ToArray(),
                selectedPieceLabel,
                statusLabel,
                clearButton
            );

            SaveScene(scene, SandCastleScenePath);
        }

        private static BirdFlightLevelCatalog CreateBirdFlightLevelCatalog(MaterialSet materials)
        {
            var existingCatalog = AssetDatabase.LoadAssetAtPath<BirdFlightLevelCatalog>(BirdFlightLevelCatalogPath);
            if (existingCatalog != null)
            {
                return existingCatalog;
            }

            var levelPrefabs = new[]
            {
                EnsureBirdLevelPrefab(
                    BirdFlightLevelPrefabRoot + "/Level_01_EasyBreeze.prefab",
                    materials,
                    "Level_01_EasyBreeze",
                    "level_01",
                    "Easy Breeze",
                    "Tap to flap through the shells.",
                    new Vector3(-7.5f, 0.2f, 0f),
                    new[]
                    {
                        new Vector4(-1.2f, 2.5f, 1.6f, 4.4f),
                        new Vector4(-1.2f, -3.35f, 1.6f, 2.6f),
                        new Vector4(3.4f, 3.6f, 1.7f, 2.5f),
                        new Vector4(3.4f, -2.7f, 1.7f, 4f),
                        new Vector4(0f, 5.75f, 20f, 1f),
                    },
                    new Vector3(7.3f, 0.1f, -0.2f)
                ),
                EnsureBirdLevelPrefab(
                    BirdFlightLevelPrefabRoot + "/Level_02_WindyPath.prefab",
                    materials,
                    "Level_02_WindyPath",
                    "level_02",
                    "Windy Path",
                    "The gaps are tighter now.",
                    new Vector3(-7.5f, -0.1f, 0f),
                    new[]
                    {
                        new Vector4(-2.1f, 3.65f, 1.5f, 2.7f),
                        new Vector4(-2.1f, -2.55f, 1.5f, 3.9f),
                        new Vector4(1.4f, 4.3f, 1.35f, 1.8f),
                        new Vector4(1.4f, -2.9f, 1.35f, 3.3f),
                        new Vector4(4.9f, 2.2f, 1.45f, 4.1f),
                        new Vector4(4.9f, -4.1f, 1.45f, 1.4f),
                        new Vector4(0f, 5.75f, 20f, 1f),
                    },
                    new Vector3(8.1f, 1.4f, -0.2f)
                ),
            };

            var catalog = ScriptableObject.CreateInstance<BirdFlightLevelCatalog>();
            AssetDatabase.CreateAsset(catalog, BirdFlightLevelCatalogPath);

            var serializedObject = new SerializedObject(catalog);
            var levelPrefabsProperty = serializedObject.FindProperty("levelPrefabs");
            levelPrefabsProperty.arraySize = levelPrefabs.Length;
            for (var index = 0; index < levelPrefabs.Length; index += 1)
            {
                levelPrefabsProperty.GetArrayElementAtIndex(index).objectReferenceValue = levelPrefabs[index];
            }

            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(catalog);
            AssetDatabase.SaveAssets();
            AssetDatabase.ImportAsset(BirdFlightLevelCatalogPath);
            return AssetDatabase.LoadAssetAtPath<BirdFlightLevelCatalog>(BirdFlightLevelCatalogPath);
        }

        private static BirdFlightLevelDefinition EnsureBirdLevelPrefab(
            string prefabPath,
            MaterialSet materials,
            string rootName,
            string levelId,
            string displayName,
            string hintText,
            Vector3 spawnPosition,
            IReadOnlyList<Vector4> obstacleRects,
            Vector3 goalPosition)
        {
            var existingPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
            if (existingPrefab != null)
            {
                return existingPrefab.GetComponent<BirdFlightLevelDefinition>();
            }

            return CreateOrReplaceBirdLevelPrefab(
                prefabPath,
                materials,
                rootName,
                levelId,
                displayName,
                hintText,
                spawnPosition,
                obstacleRects,
                goalPosition
            );
        }

        private static BirdFlightLevelDefinition CreateOrReplaceBirdLevelPrefab(
            string prefabPath,
            MaterialSet materials,
            string rootName,
            string levelId,
            string displayName,
            string hintText,
            Vector3 spawnPosition,
            IReadOnlyList<Vector4> obstacleRects,
            Vector3 goalPosition)
        {
            var temporaryRoot = new GameObject(rootName);
            PopulateBirdLevel(
                temporaryRoot.transform,
                materials,
                levelId,
                displayName,
                hintText,
                spawnPosition,
                obstacleRects,
                goalPosition
            );

            PrefabUtility.SaveAsPrefabAsset(temporaryRoot, prefabPath);
            Object.DestroyImmediate(temporaryRoot);

            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
            return prefab != null ? prefab.GetComponent<BirdFlightLevelDefinition>() : null;
        }

        private static void PopulateBirdLevel(
            Transform levelRoot,
            MaterialSet materials,
            string levelId,
            string displayName,
            string hintText,
            Vector3 spawnPosition,
            IReadOnlyList<Vector4> obstacleRects,
            Vector3 goalPosition)
        {
            var levelComponent = levelRoot.gameObject.AddComponent<BirdFlightLevelDefinition>();

            var spawnPoint = new GameObject("SpawnPoint").transform;
            spawnPoint.SetParent(levelRoot, false);
            spawnPoint.localPosition = spawnPosition;

            for (var index = 0; index < obstacleRects.Count; index += 1)
            {
                var obstacleData = obstacleRects[index];
                var obstacle = CreateQuad(
                    "Obstacle_" + index,
                    levelRoot,
                    new Vector3(obstacleData.x, obstacleData.y, 0f),
                    new Vector3(obstacleData.z, obstacleData.w, 1f),
                    materials.Obstacle,
                    false
                );
                var obstacleCollider = obstacle.AddComponent<BoxCollider2D>();
                obstacleCollider.size = Vector2.one;
            }

            var goal = CreateSphere("Goal", levelRoot, goalPosition, new Vector3(0.82f, 0.82f, 0.82f), materials.Goal, false);
            goal.transform.localScale = new Vector3(0.82f, 0.82f, 1f);
            goal.transform.localRotation = Quaternion.Euler(0f, 0f, 45f);
            var goalCollider = goal.AddComponent<CircleCollider2D>();
            goalCollider.isTrigger = true;
            var goalComponent = goal.AddComponent<BirdFlightGoal>();

            levelComponent.Configure(levelId, displayName, hintText, spawnPoint, goalComponent);
        }

        private static void UpdateBootstrapScene()
        {
            if (!File.Exists(Path.Combine(Directory.GetCurrentDirectory(), BootstrapScenePath)))
            {
                return;
            }

            var bootstrapScene = EditorSceneManager.OpenScene(BootstrapScenePath, OpenSceneMode.Single);
            var bootstrapper = Object.FindFirstObjectByType<SceneBootstrapper>();
            if (bootstrapper != null)
            {
                var serializedObject = new SerializedObject(bootstrapper);
                serializedObject.FindProperty("sceneName").stringValue = "Beach";
                serializedObject.ApplyModifiedPropertiesWithoutUndo();
                EditorUtility.SetDirty(bootstrapper);
            }

            EditorSceneManager.SaveScene(bootstrapScene);
        }

        private static void UpdateBuildSettings()
        {
            EditorBuildSettings.scenes = new[]
            {
                new EditorBuildSettingsScene(BootstrapScenePath, true),
                new EditorBuildSettingsScene(BeachScenePath, true),
                new EditorBuildSettingsScene(BirdFlightScenePath, true),
                new EditorBuildSettingsScene(SandCastleScenePath, true),
                new EditorBuildSettingsScene(ToyBoxScenePath, true),
            };
        }

        private static Dictionary<string, GameObject> CreateSandCastlePiecePrefabs(MaterialSet materials)
        {
            var prefabs = new Dictionary<string, GameObject>();
            prefabs["mound"] = CreateOrReplacePiecePrefab(
                Path.Combine(SandCastlePrefabRoot, "SandMound.prefab"),
                "mound",
                materials.Sand,
                materials.ShellAccent
            );
            prefabs["tower"] = CreateOrReplacePiecePrefab(
                Path.Combine(SandCastlePrefabRoot, "SandTower.prefab"),
                "tower",
                materials.CastleAccent,
                materials.ShellAccent
            );
            prefabs["wall"] = CreateOrReplacePiecePrefab(
                Path.Combine(SandCastlePrefabRoot, "SandWall.prefab"),
                "wall",
                materials.BirdAccent,
                materials.ShellAccent
            );
            return prefabs;
        }

        private static GameObject CreateOrReplacePiecePrefab(string prefabPath, string pieceId, Material primaryMaterial, Material accentMaterial)
        {
            var temporaryRoot = new GameObject(Path.GetFileNameWithoutExtension(prefabPath));

            switch (pieceId)
            {
                case "mound":
                    CreateQuad("Body", temporaryRoot.transform, Vector3.zero, new Vector3(1f, 0.62f, 1f), primaryMaterial, false);
                    CreateQuad("Crest", temporaryRoot.transform, new Vector3(0f, 0.2f, -0.05f), new Vector3(0.46f, 0.24f, 1f), accentMaterial, false);
                    break;
                case "tower":
                    CreateQuad("Body", temporaryRoot.transform, new Vector3(0f, -0.02f, 0f), new Vector3(0.72f, 1.05f, 1f), primaryMaterial, false);
                    CreateQuad("Cap", temporaryRoot.transform, new Vector3(0f, 0.46f, -0.05f), new Vector3(0.9f, 0.18f, 1f), accentMaterial, false);
                    break;
                case "wall":
                    CreateQuad("Body", temporaryRoot.transform, Vector3.zero, new Vector3(1.12f, 0.42f, 1f), primaryMaterial, false);
                    CreateQuad("Lip", temporaryRoot.transform, new Vector3(0f, 0.18f, -0.05f), new Vector3(0.88f, 0.12f, 1f), accentMaterial, false);
                    break;
            }

            PrefabUtility.SaveAsPrefabAsset(temporaryRoot, prefabPath);
            Object.DestroyImmediate(temporaryRoot);
            return AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
        }

        private static MaterialSet CreateMaterials()
        {
            return new MaterialSet
            {
                Sky = CreateOrUpdateMaterial(BeachMaterialRoot + "/BeachSky.mat", new Color(0.68f, 0.88f, 0.96f)),
                Water = CreateOrUpdateMaterial(BeachMaterialRoot + "/BeachWater.mat", new Color(0.31f, 0.73f, 0.87f)),
                Sand = CreateOrUpdateMaterial(BeachMaterialRoot + "/BeachSand.mat", new Color(0.95f, 0.84f, 0.61f)),
                ShellAccent = CreateOrUpdateMaterial(BeachMaterialRoot + "/ShellAccent.mat", new Color(1f, 0.94f, 0.74f)),
                BirdAccent = CreateOrUpdateMaterial(BirdFlightMaterialRoot + "/BirdAccent.mat", new Color(0.98f, 0.71f, 0.3f)),
                CastleAccent = CreateOrUpdateMaterial(SandCastleMaterialRoot + "/CastleAccent.mat", new Color(0.83f, 0.57f, 0.31f)),
                Obstacle = CreateOrUpdateMaterial(BirdFlightMaterialRoot + "/BirdObstacle.mat", new Color(0.82f, 0.58f, 0.34f)),
                Goal = CreateOrUpdateMaterial(BirdFlightMaterialRoot + "/BirdGoal.mat", new Color(0.99f, 0.93f, 0.54f)),
                BoardTile = CreateOrUpdateMaterial(SandCastleMaterialRoot + "/BoardTile.mat", new Color(0.97f, 0.87f, 0.66f)),
                BoardTileAlt = CreateOrUpdateMaterial(SandCastleMaterialRoot + "/BoardTileAlt.mat", new Color(0.94f, 0.8f, 0.56f)),
            };
        }

        private static (Font regularFont, Font boldFont) LoadFonts()
        {
            var regularFont = AssetDatabase.LoadAssetAtPath<Font>(RegularFontPath) ??
                AssetDatabase.GetBuiltinExtraResource<Font>("Arial.ttf");
            var boldFont = AssetDatabase.LoadAssetAtPath<Font>(BoldFontPath) ?? regularFont;
            return (regularFont, boldFont);
        }

        private static void ApplyBirdControllerConfiguration(
            BirdFlightGameController controller,
            MiniGameStateStore stateStore,
            BirdFlightPlayer player,
            BirdFlightLevelCatalog levelCatalog,
            Transform levelRoot,
            Text levelLabel,
            Text hintLabel,
            Text statusLabel,
            Button resetButton)
        {
            controller.ConfigureAuthoringReferences(
                stateStore,
                player,
                levelCatalog,
                levelRoot,
                levelLabel,
                hintLabel,
                statusLabel,
                resetButton
            );
            EditorUtility.SetDirty(controller);
        }

        private static void ApplySandCastleControllerConfiguration(
            SandCastleBuilderController controller,
            MiniGameStateStore stateStore,
            Transform piecesRoot,
            IReadOnlyDictionary<string, GameObject> prefabs,
            SandCastleGridCell[] gridCells,
            SandCastlePaletteButton[] paletteButtons,
            Text selectedPieceLabel,
            Text statusLabel,
            Button clearButton)
        {
            var serializedObject = new SerializedObject(controller);
            serializedObject.FindProperty("stateStore").objectReferenceValue = stateStore;
            serializedObject.FindProperty("piecesRoot").objectReferenceValue = piecesRoot;
            serializedObject.FindProperty("selectedPieceLabel").objectReferenceValue = selectedPieceLabel;
            serializedObject.FindProperty("statusLabel").objectReferenceValue = statusLabel;
            serializedObject.FindProperty("clearButton").objectReferenceValue = clearButton;

            var pieceDefinitionsProperty = serializedObject.FindProperty("pieceDefinitions");
            pieceDefinitionsProperty.arraySize = 3;
            ConfigurePieceDefinition(pieceDefinitionsProperty.GetArrayElementAtIndex(0), "mound", "Mound", prefabs["mound"]);
            ConfigurePieceDefinition(pieceDefinitionsProperty.GetArrayElementAtIndex(1), "tower", "Tower", prefabs["tower"]);
            ConfigurePieceDefinition(pieceDefinitionsProperty.GetArrayElementAtIndex(2), "wall", "Wall", prefabs["wall"]);

            var gridCellsProperty = serializedObject.FindProperty("gridCells");
            gridCellsProperty.arraySize = gridCells.Length;
            for (var index = 0; index < gridCells.Length; index += 1)
            {
                gridCellsProperty.GetArrayElementAtIndex(index).objectReferenceValue = gridCells[index];
            }

            var paletteButtonsProperty = serializedObject.FindProperty("paletteButtons");
            paletteButtonsProperty.arraySize = paletteButtons.Length;
            for (var index = 0; index < paletteButtons.Length; index += 1)
            {
                paletteButtonsProperty.GetArrayElementAtIndex(index).objectReferenceValue = paletteButtons[index];
            }

            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(controller);
        }

        private static void ConfigurePieceDefinition(SerializedProperty property, string pieceId, string displayName, Object prefab)
        {
            property.FindPropertyRelative("PieceId").stringValue = pieceId;
            property.FindPropertyRelative("DisplayName").stringValue = displayName;
            property.FindPropertyRelative("Prefab").objectReferenceValue = prefab;
        }

        private static Camera CreateOrthographicCamera(string name, Vector3 position, float orthographicSize, Color backgroundColor)
        {
            var cameraObject = new GameObject(name, typeof(Camera), typeof(AudioListener));
            var camera = cameraObject.GetComponent<Camera>();
            camera.tag = "MainCamera";
            camera.orthographic = true;
            camera.orthographicSize = orthographicSize;
            camera.backgroundColor = backgroundColor;
            camera.clearFlags = CameraClearFlags.SolidColor;
            cameraObject.transform.position = position;
            cameraObject.transform.rotation = Quaternion.identity;
            return camera;
        }

        private static void ConfigureCameraFollow(
            CameraFollow2D cameraFollow,
            Camera worldCamera,
            Vector2 deadZoneSize,
            float smoothTime,
            float maxSpeed,
            bool clampX,
            Vector2 xRange,
            bool clampY,
            Vector2 yRange)
        {
            var serializedObject = new SerializedObject(cameraFollow);
            serializedObject.FindProperty("worldCamera").objectReferenceValue = worldCamera;
            serializedObject.FindProperty("deadZoneSize").vector2Value = deadZoneSize;
            serializedObject.FindProperty("smoothTime").floatValue = smoothTime;
            serializedObject.FindProperty("maxSpeed").floatValue = maxSpeed;
            serializedObject.FindProperty("clampX").boolValue = clampX;
            serializedObject.FindProperty("xRange").vector2Value = xRange;
            serializedObject.FindProperty("clampY").boolValue = clampY;
            serializedObject.FindProperty("yRange").vector2Value = yRange;
            serializedObject.FindProperty("snapOnAcquire").boolValue = true;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(cameraFollow);
        }

        private static Canvas CreateCanvas(string name)
        {
            var canvasObject = new GameObject(name, typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            var canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;

            var scaler = canvasObject.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280f, 720f);
            scaler.matchWidthOrHeight = 0.5f;
            return canvas;
        }

        private static Image CreatePanel(
            Transform parent,
            string name,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 pivot,
            Vector2 anchoredPosition,
            Vector2 sizeDelta,
            Color color)
        {
            var panelObject = new GameObject(name, typeof(RectTransform), typeof(Image));
            panelObject.transform.SetParent(parent, false);
            var rectTransform = panelObject.GetComponent<RectTransform>();
            rectTransform.anchorMin = anchorMin;
            rectTransform.anchorMax = anchorMax;
            rectTransform.pivot = pivot;
            rectTransform.anchoredPosition = anchoredPosition;
            rectTransform.sizeDelta = sizeDelta;
            var image = panelObject.GetComponent<Image>();
            image.color = color;
            return image;
        }

        private static Text CreateText(
            Transform parent,
            string name,
            string text,
            Font font,
            int fontSize,
            Color color,
            TextAnchor alignment,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 pivot,
            Vector2 anchoredPosition,
            Vector2 sizeDelta)
        {
            var textObject = new GameObject(name, typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(parent, false);
            var rectTransform = textObject.GetComponent<RectTransform>();
            rectTransform.anchorMin = anchorMin;
            rectTransform.anchorMax = anchorMax;
            rectTransform.pivot = pivot;
            rectTransform.anchoredPosition = anchoredPosition;
            rectTransform.sizeDelta = sizeDelta;

            var textComponent = textObject.GetComponent<Text>();
            textComponent.text = text;
            textComponent.font = font;
            textComponent.fontSize = fontSize;
            textComponent.color = color;
            textComponent.alignment = alignment;
            textComponent.horizontalOverflow = HorizontalWrapMode.Wrap;
            textComponent.verticalOverflow = VerticalWrapMode.Overflow;
            return textComponent;
        }

        private static Button CreateButton(
            Transform parent,
            string name,
            string label,
            Font font,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 pivot,
            Vector2 anchoredPosition,
            Vector2 sizeDelta,
            Color backgroundColor,
            Color textColor)
        {
            var buttonObject = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            buttonObject.transform.SetParent(parent, false);
            var rectTransform = buttonObject.GetComponent<RectTransform>();
            rectTransform.anchorMin = anchorMin;
            rectTransform.anchorMax = anchorMax;
            rectTransform.pivot = pivot;
            rectTransform.anchoredPosition = anchoredPosition;
            rectTransform.sizeDelta = sizeDelta;

            var image = buttonObject.GetComponent<Image>();
            image.color = backgroundColor;

            var button = buttonObject.GetComponent<Button>();
            button.targetGraphic = image;

            CreateText(
                buttonObject.transform,
                "Label",
                label,
                font,
                26,
                textColor,
                TextAnchor.MiddleCenter,
                new Vector2(0f, 0f),
                new Vector2(1f, 1f),
                new Vector2(0.5f, 0.5f),
                Vector2.zero,
                Vector2.zero
            );

            return button;
        }

        private static TextMesh AddWorldLabel(
            Transform parent,
            string name,
            string text,
            Font font,
            Vector3 localPosition,
            Color color,
            int fontSize,
            float characterSize)
        {
            var labelObject = new GameObject(name, typeof(TextMesh));
            labelObject.transform.SetParent(parent, false);
            labelObject.transform.localPosition = localPosition;

            var textMesh = labelObject.GetComponent<TextMesh>();
            textMesh.text = text;
            textMesh.font = font;
            textMesh.fontSize = fontSize;
            textMesh.characterSize = characterSize;
            textMesh.color = color;
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAlignment.Center;

            var renderer = labelObject.GetComponent<MeshRenderer>();
            if (font != null && font.material != null)
            {
                renderer.sharedMaterial = font.material;
            }

            return textMesh;
        }

        private static GameObject CreateQuad(string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material, bool keepCollider)
        {
            var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            quad.name = name;
            quad.transform.SetParent(parent, false);
            quad.transform.localPosition = localPosition;
            quad.transform.localScale = localScale;
            ApplyMaterial(quad, material);
            if (!keepCollider)
            {
                Remove3DCollider(quad);
            }
            return quad;
        }

        private static GameObject CreateSphere(string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material, bool keepCollider)
        {
            return CreateQuad(name, parent, localPosition, new Vector3(localScale.x, localScale.y, 1f), material, keepCollider);
        }

        private static GameObject CreateCapsule(string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material, bool keepCollider)
        {
            return CreateQuad(name, parent, localPosition, new Vector3(localScale.x, localScale.y, 1f), material, keepCollider);
        }

        private static GameObject CreateCylinder(string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material, bool keepCollider)
        {
            return CreateQuad(name, parent, localPosition, new Vector3(localScale.x, localScale.y, 1f), material, keepCollider);
        }

        private static GameObject CreateCube(string name, Transform parent, Vector3 localPosition, Vector3 localScale, Material material, bool keepCollider)
        {
            return CreateQuad(name, parent, localPosition, new Vector3(localScale.x, localScale.y, 1f), material, keepCollider);
        }

        private static void ApplyMaterial(GameObject gameObject, Material material)
        {
            var renderer = gameObject.GetComponent<Renderer>();
            if (renderer != null)
            {
                renderer.sharedMaterial = material;
                renderer.shadowCastingMode = ShadowCastingMode.Off;
                renderer.receiveShadows = false;
            }
        }

        private static void Remove3DCollider(GameObject gameObject)
        {
            var collider = gameObject.GetComponent<Collider>();
            if (collider != null)
            {
                Object.DestroyImmediate(collider);
            }
        }

        private static Material CreateOrUpdateMaterial(string assetPath, Color color)
        {
            var material = AssetDatabase.LoadAssetAtPath<Material>(assetPath);
            if (material == null)
            {
                material = new Material(ResolveFlatShader());
                AssetDatabase.CreateAsset(material, assetPath);
            }

            material.shader = ResolveFlatShader();
            material.color = color;
            EditorUtility.SetDirty(material);
            return material;
        }

        private static Shader ResolveFlatShader()
        {
            return Shader.Find("Universal Render Pipeline/Unlit") ??
                Shader.Find("Unlit/Color") ??
                Shader.Find("Sprites/Default");
        }

        private static CharacterSpawnPoint CreateCharacterSpawnPoint(
            string name,
            Vector3 position,
            string worldId,
            string stateKey,
            Vector2 xRange,
            Vector2 yRange)
        {
            var spawnObject = new GameObject(name);
            spawnObject.transform.position = position;

            var spawnPoint = spawnObject.AddComponent<CharacterSpawnPoint>();
            var serializedObject = new SerializedObject(spawnPoint);
            serializedObject.FindProperty("worldId").stringValue = worldId;
            serializedObject.FindProperty("stateKey").stringValue = stateKey;
            serializedObject.FindProperty("clampX").boolValue = true;
            serializedObject.FindProperty("xRange").vector2Value = xRange;
            serializedObject.FindProperty("clampY").boolValue = true;
            serializedObject.FindProperty("yRange").vector2Value = yRange;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(spawnPoint);
            return spawnPoint;
        }

        private static void EnsureFolder(string assetPath)
        {
            if (AssetDatabase.IsValidFolder(assetPath))
            {
                return;
            }

            var parentPath = Path.GetDirectoryName(assetPath)?.Replace("\\", "/");
            if (!string.IsNullOrWhiteSpace(parentPath) && !AssetDatabase.IsValidFolder(parentPath))
            {
                EnsureFolder(parentPath);
            }

            var folderName = Path.GetFileName(assetPath);
            AssetDatabase.CreateFolder(parentPath ?? "Assets", folderName);
        }

        private static void SaveScene(UnityEngine.SceneManagement.Scene scene, string path)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(Directory.GetCurrentDirectory(), path)) ?? string.Empty);
            EditorSceneManager.SaveScene(scene, path);
        }
    }
}

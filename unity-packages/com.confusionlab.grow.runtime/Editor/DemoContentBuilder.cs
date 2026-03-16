using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using ConfusionLab.Grow.Runtime;

namespace ConfusionLab.Grow.Editor
{
    public static class DemoContentBuilder
    {
        public const string DemoScenePath = "Assets/Scenes/ToyBoxDemo.unity";

        private const string DemoRootPath = "Assets/Demo";
        private const string DemoMaterialsPath = DemoRootPath + "/Materials";
        private const string DemoPrefabsPath = DemoRootPath + "/Prefabs";
        private const string CharacterAssetsPath = "Assets/Characters";
        private const string CatAssetsPath = CharacterAssetsPath + "/Cat";
        private const string CatSpriteAssetPath = CatAssetsPath + "/base.png";
        private const string DemoWorldId = "toy_box_demo";
        private const string DemoContentRevision = "toy_box_demo_v1";

        [MenuItem("Grow/Generate Demo Content")]
        public static void GenerateDemoContent()
        {
            EnsureFolder("Assets", "Demo");
            EnsureFolder(DemoRootPath, "Materials");
            EnsureFolder(DemoRootPath, "Prefabs");
            EnsureFolder("Assets", "Characters");
            EnsureFolder(CharacterAssetsPath, "Cat");

            var catSprite = ImportCatSprite();
            var materials = BuildMaterials();
            var prefabs = BuildPrefabs(materials, catSprite);
            BuildDemoScene(materials, prefabs);
            EnsureEditorBuildScenes();

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
        }

        private static DemoMaterials BuildMaterials()
        {
            return new DemoMaterials
            {
                Background = CreateMaterial("DemoBackground.mat", new Color(0.95f, 0.91f, 0.82f, 1f)),
                Inventory = CreateMaterial("DemoInventory.mat", new Color(0.92f, 0.84f, 0.56f, 1f)),
                Character = CreateMaterial("DemoCharacter.mat", new Color(0.99f, 0.74f, 0.39f, 1f)),
                Apple = CreateMaterial("DemoApple.mat", new Color(0.96f, 0.31f, 0.29f, 1f)),
                Star = CreateMaterial("DemoStar.mat", new Color(0.97f, 0.86f, 0.28f, 1f)),
                ChestClosed = CreateMaterial("DemoChestClosed.mat", new Color(0.63f, 0.42f, 0.22f, 1f)),
                ChestOpen = CreateMaterial("DemoChestOpen.mat", new Color(0.33f, 0.73f, 0.47f, 1f)),
                LampOff = CreateMaterial("DemoLampOff.mat", new Color(0.52f, 0.56f, 0.63f, 1f)),
                LampOn = CreateMaterial("DemoLampOn.mat", new Color(1f, 0.88f, 0.46f, 1f)),
                Statue = CreateMaterial("DemoStatue.mat", new Color(0.57f, 0.66f, 0.82f, 1f)),
                Sign = CreateMaterial("DemoSign.mat", new Color(0.87f, 0.71f, 0.43f, 1f)),
                Shadow = CreateMaterial("DemoShadow.mat", new Color(0.1f, 0.12f, 0.16f, 0.18f), "Unlit/Transparent"),
            };
        }

        private static DemoPrefabs BuildPrefabs(DemoMaterials materials, Sprite catSprite)
        {
            return new DemoPrefabs
            {
                InventoryItemView = CreateInventoryItemViewPrefab(materials),
                Character = CreateCharacterPrefab(materials, catSprite),
                AppleCollectible = CreateCollectiblePrefab(
                    "AppleCollectible",
                    "apple",
                    "collectible.apple_1",
                    materials.Apple,
                    "APPLE"
                ),
                StarCollectible = CreateCollectiblePrefab(
                    "StarCollectible",
                    "star",
                    "collectible.star_1",
                    materials.Star,
                    "STAR"
                ),
                ChestTarget = CreateChestPrefab(materials),
                LampProp = CreateLampPrefab(materials),
                StatueProp = CreateUnlockStatuePrefab(materials),
            };
        }

        private static void BuildDemoScene(DemoMaterials materials, DemoPrefabs prefabs)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var cameraRoot = new GameObject("Main Camera");
            cameraRoot.tag = "MainCamera";
            var camera = cameraRoot.AddComponent<Camera>();
            camera.orthographic = true;
            camera.orthographicSize = 4.5f;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(0.98f, 0.95f, 0.88f, 1f);
            cameraRoot.transform.position = new Vector3(0f, 0f, -10f);

            var background = CreateVisualQuad("Background", materials.Background, new Vector3(0f, 0f, 6f), new Vector3(12f, 8f, 1f));
            background.AddComponent<TapToMoveSurface>();

            var systems = new GameObject("DemoSystems");
            var inventoryStore = systems.AddComponent<InventoryStore>();
            SetString(inventoryStore, "worldId", DemoWorldId);
            SetString(inventoryStore, "contentRevision", DemoContentRevision);
            SetString(inventoryStore, "stateKey", "inventoryItems");

            systems.AddComponent<DemoHud>();

            var rackRoot = new GameObject("InventoryRack");
            var rack = rackRoot.AddComponent<InventoryRack>();
            SetObjectReference(rack, "inventoryStore", inventoryStore);
            SetObjectReference(rack, "itemViewPrefab", prefabs.InventoryItemView.GetComponent<InventoryItemView>());
            SetVector3(rack, "localStartPosition", new Vector3(-4.3f, -3.35f, 0f));
            SetVector3(rack, "localSlotSpacing", new Vector3(1.1f, 0f, 0f));

            var spawnPoint = new GameObject("CharacterSpawnPoint");
            spawnPoint.transform.position = new Vector3(-4f, -0.8f, 0f);
            var characterSpawn = spawnPoint.AddComponent<CharacterSpawnPoint>();
            SetObjectReference(characterSpawn, "characterPrefab", prefabs.Character);

            PlacePrefab(prefabs.AppleCollectible, new Vector3(-1.6f, -0.8f, 0f), scene);
            PlacePrefab(prefabs.StarCollectible, new Vector3(1.1f, 0.8f, 0f), scene);
            PlacePrefab(prefabs.ChestTarget, new Vector3(3.4f, -0.9f, 0f), scene);
            PlacePrefab(prefabs.LampProp, new Vector3(0.5f, 1.9f, 0f), scene);
            PlacePrefab(prefabs.StatueProp, new Vector3(4.3f, 1.75f, 0f), scene);

            CreateInstructionLabel(
                "Instructions",
                "Tap fruit to collect.\nDrag inventory onto the chest.\nTap lamp to persist on/off.\nTap the ground to make the cat hop.",
                new Vector3(-0.2f, 3.1f, 0f),
                52,
                Color.black
            );
            CreateInstructionLabel(
                "UnlockSign",
                "Statue listens to unlock_demo_statue",
                new Vector3(4.25f, 0.95f, 0f),
                36,
                new Color(0.22f, 0.24f, 0.28f, 1f)
            );

            EditorSceneManager.SaveScene(scene, DemoScenePath);
        }

        private static GameObject CreateInventoryItemViewPrefab(DemoMaterials materials)
        {
            var root = CreateVisualQuad("InventoryItemView", materials.Inventory, Vector3.zero, new Vector3(0.85f, 0.85f, 0.1f));
            root.AddComponent<Draggable2D>();
            var view = root.AddComponent<InventoryItemView>();
            var label = CreateTextChild(root, "Label", new Vector3(0f, -0.72f, -0.2f), 42, Color.black);
            SetObjectReference(view, "draggable", root.GetComponent<Draggable2D>());
            SetObjectReferenceArray(view, "tintRenderers", new Object[] { root.GetComponent<MeshRenderer>() });
            SetObjectReference(view, "labelText", label);
            return SavePrefabAsset("InventoryItemView.prefab", root);
        }

        private static GameObject CreateCharacterPrefab(DemoMaterials materials, Sprite catSprite)
        {
            var root = new GameObject("Character");
            var collider = root.AddComponent<BoxCollider>();
            collider.size = new Vector3(1.6f, 1.2f, 0.2f);
            collider.center = new Vector3(0f, -0.05f, 0f);

            var shadow = CreateVisualQuad("Shadow", materials.Shadow, Vector3.zero, new Vector3(0.92f, 0.28f, 0.1f));
            shadow.transform.SetParent(root.transform, false);
            shadow.transform.localPosition = new Vector3(0f, -0.56f, 0.12f);
            Object.DestroyImmediate(shadow.GetComponent<Collider>());

            var visualRoot = new GameObject("VisualRoot");
            visualRoot.transform.SetParent(root.transform, false);

            var accentPlate = CreateVisualQuad("AccentPlate", materials.Character, Vector3.zero, new Vector3(1.55f, 1.25f, 0.1f));
            accentPlate.transform.SetParent(visualRoot.transform, false);
            accentPlate.transform.localPosition = new Vector3(0f, 0.02f, 0.08f);
            Object.DestroyImmediate(accentPlate.GetComponent<Collider>());

            if (catSprite != null)
            {
                var spriteRoot = CreateSpriteObject("CatSprite", catSprite, Vector3.zero);
                spriteRoot.transform.SetParent(visualRoot.transform, false);
                spriteRoot.transform.localPosition = new Vector3(0f, 0.08f, 0f);
            }
            else
            {
                var fallbackVisual = CreateVisualQuad("CatFallback", materials.Character, Vector3.zero, new Vector3(1.35f, 1.15f, 0.1f));
                fallbackVisual.transform.SetParent(visualRoot.transform, false);
                fallbackVisual.transform.localPosition = new Vector3(0f, 0.08f, 0f);
                Object.DestroyImmediate(fallbackVisual.GetComponent<Collider>());
            }

            var persisted = root.AddComponent<PersistedPosition2D>();
            SetString(persisted, "worldId", DemoWorldId);
            SetString(persisted, "contentRevision", DemoContentRevision);
            SetString(persisted, "stateKey", "characterPosition");
            SetBool(persisted, "saveOnDisable", true);

            var mover = root.AddComponent<CharacterMover2D>();
            SetObjectReference(mover, "visualRoot", visualRoot.transform);
            SetObjectReference(mover, "shadowRoot", shadow.transform);
            SetObjectReferenceArray(mover, "shadowRenderers", new Object[] { shadow.GetComponent<MeshRenderer>() });
            SetObjectReference(mover, "persistedPosition", persisted);
            SetBool(mover, "clampX", true);
            SetVector2(mover, "xRange", new Vector2(-5.1f, 5.1f));
            SetBool(mover, "clampY", true);
            SetVector2(mover, "yRange", new Vector2(-2.5f, 2.5f));

            var actor = root.AddComponent<CharacterActor>();
            var label = CreateTextChild(root, "Label", new Vector3(0f, -1.12f, -0.1f), 48, Color.black);
            SetObjectReferenceArray(actor, "tintRenderers", new Object[] { accentPlate.GetComponent<MeshRenderer>() });
            SetObjectReference(actor, "labelText", label);

            return SavePrefabAsset("Character.prefab", root);
        }

        private static GameObject CreateCollectiblePrefab(
            string prefabName,
            string itemId,
            string collectedStateKey,
            Material material,
            string labelText)
        {
            var root = new GameObject(prefabName);
            var collider = root.AddComponent<BoxCollider>();
            collider.size = new Vector3(0.85f, 0.85f, 0.2f);

            var visual = CreateVisualQuad("Visual", material, Vector3.zero, new Vector3(0.8f, 0.8f, 0.1f));
            visual.transform.SetParent(root.transform, false);
            var label = CreateTextChild(visual, "Label", new Vector3(0f, -0.72f, -0.1f), 40, Color.black);
            label.text = labelText;

            var collectible = root.AddComponent<CollectibleItem>();
            SetString(collectible, "itemId", itemId);
            SetInt(collectible, "quantity", 1);
            SetString(collectible, "worldId", DemoWorldId);
            SetString(collectible, "contentRevision", DemoContentRevision);
            SetString(collectible, "collectedStateKey", collectedStateKey);
            SetObjectReferenceArray(collectible, "targets", new Object[] { visual });

            return SavePrefabAsset(prefabName + ".prefab", root);
        }

        private static GameObject CreateChestPrefab(DemoMaterials materials)
        {
            var root = new GameObject("ChestTarget");
            var collider = root.AddComponent<BoxCollider>();
            collider.size = new Vector3(1.5f, 1.4f, 0.2f);

            var closedVisual = CreateVisualQuad("Closed", materials.ChestClosed, Vector3.zero, new Vector3(1.35f, 1.2f, 0.1f));
            closedVisual.transform.SetParent(root.transform, false);
            CreateTextChild(closedVisual, "Label", new Vector3(0f, -0.78f, -0.1f), 34, Color.black).text = "CHEST";

            var openVisual = CreateVisualQuad("Open", materials.ChestOpen, Vector3.zero, new Vector3(1.35f, 1.2f, 0.1f));
            openVisual.transform.SetParent(root.transform, false);
            CreateTextChild(openVisual, "Label", new Vector3(0f, -0.78f, -0.1f), 34, Color.black).text = "OPEN";

            var target = root.AddComponent<ItemUseTarget>();
            SetString(target, "acceptedItemId", "apple");
            SetInt(target, "quantityRequired", 1);
            SetBool(target, "singleUse", true);
            SetBool(target, "allowTapToUse", true);
            SetString(target, "worldId", DemoWorldId);
            SetString(target, "contentRevision", DemoContentRevision);
            SetEnum(target, "successWriteMode", 1);
            SetString(target, "successStateKey", "appleDelivered");
            SetBool(target, "successBoolValue", true);

            var visuals = root.AddComponent<StateVisualToggle>();
            SetString(visuals, "worldId", DemoWorldId);
            SetString(visuals, "stateKey", "appleDelivered");
            SetObjectReferenceArray(visuals, "whenTrue", new Object[] { openVisual });
            SetObjectReferenceArray(visuals, "whenFalse", new Object[] { closedVisual });

            return SavePrefabAsset("ChestTarget.prefab", root);
        }

        private static GameObject CreateLampPrefab(DemoMaterials materials)
        {
            var root = new GameObject("LampProp");
            var collider = root.AddComponent<BoxCollider>();
            collider.size = new Vector3(1.1f, 1.5f, 0.2f);

            var offVisual = CreateVisualQuad("LampOff", materials.LampOff, Vector3.zero, new Vector3(0.95f, 1.35f, 0.1f));
            offVisual.transform.SetParent(root.transform, false);
            CreateTextChild(offVisual, "Label", new Vector3(0f, -0.88f, -0.1f), 34, Color.black).text = "LAMP";

            var onVisual = CreateVisualQuad("LampOn", materials.LampOn, Vector3.zero, new Vector3(0.95f, 1.35f, 0.1f));
            onVisual.transform.SetParent(root.transform, false);
            CreateTextChild(onVisual, "Label", new Vector3(0f, -0.88f, -0.1f), 34, Color.black).text = "ON";

            var worldState = root.AddComponent<WorldStateBool>();
            SetString(worldState, "worldId", DemoWorldId);
            SetString(worldState, "contentRevision", DemoContentRevision);
            SetString(worldState, "stateKey", "lampOn");

            var toggle = root.AddComponent<ToggleWorldStateOnTap>();
            SetObjectReference(toggle, "stateSource", worldState);

            var visuals = root.AddComponent<StateVisualToggle>();
            SetString(visuals, "worldId", DemoWorldId);
            SetString(visuals, "stateKey", "lampOn");
            SetObjectReferenceArray(visuals, "whenTrue", new Object[] { onVisual });
            SetObjectReferenceArray(visuals, "whenFalse", new Object[] { offVisual });

            return SavePrefabAsset("LampProp.prefab", root);
        }

        private static GameObject CreateUnlockStatuePrefab(DemoMaterials materials)
        {
            var root = new GameObject("UnlockStatue");
            var visual = CreateVisualQuad("Visual", materials.Statue, Vector3.zero, new Vector3(1.15f, 1.65f, 0.1f));
            visual.transform.SetParent(root.transform, false);
            CreateTextChild(visual, "Label", new Vector3(0f, -1.05f, -0.1f), 34, Color.black).text = "STATUE";

            var gate = root.AddComponent<UnlockGate>();
            SetString(gate, "unlockId", "unlock_demo_statue");
            SetObjectReferenceArray(gate, "targets", new Object[] { visual });

            return SavePrefabAsset("UnlockStatue.prefab", root);
        }

        private static void PlacePrefab(GameObject prefab, Vector3 position, Scene scene)
        {
            if (prefab == null)
            {
                return;
            }

            var instance = PrefabUtility.InstantiatePrefab(prefab, scene) as GameObject;
            if (instance == null)
            {
                return;
            }

            instance.transform.position = position;
            instance.transform.rotation = Quaternion.identity;
        }

        private static Material CreateMaterial(string fileName, Color color, string shaderName = "Unlit/Color")
        {
            var assetPath = DemoMaterialsPath + "/" + fileName;
            var material = AssetDatabase.LoadAssetAtPath<Material>(assetPath);
            if (material == null)
            {
                material = new Material(Shader.Find(shaderName));
                AssetDatabase.CreateAsset(material, assetPath);
            }

            if (material.shader == null || material.shader.name != shaderName)
            {
                material.shader = Shader.Find(shaderName);
            }
            material.color = color;
            EditorUtility.SetDirty(material);
            return material;
        }

        private static GameObject SavePrefabAsset(string fileName, GameObject root)
        {
            var assetPath = DemoPrefabsPath + "/" + fileName;
            var prefab = PrefabUtility.SaveAsPrefabAsset(root, assetPath);
            Object.DestroyImmediate(root);
            return prefab;
        }

        private static GameObject CreateVisualQuad(string name, Material material, Vector3 position, Vector3 scale)
        {
            var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            quad.name = name;
            quad.transform.position = position;
            quad.transform.localScale = scale;
            var renderer = quad.GetComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            return quad;
        }

        private static GameObject CreateSpriteObject(string name, Sprite sprite, Vector3 localPosition)
        {
            var root = new GameObject(name);
            root.transform.localPosition = localPosition;
            var renderer = root.AddComponent<SpriteRenderer>();
            renderer.sprite = sprite;
            renderer.sortingOrder = 5;
            return root;
        }

        private static TextMesh CreateTextChild(
            GameObject parent,
            string name,
            Vector3 localPosition,
            int fontSize,
            Color color)
        {
            var labelRoot = new GameObject(name);
            labelRoot.transform.SetParent(parent.transform, false);
            labelRoot.transform.localPosition = localPosition;
            var textMesh = labelRoot.AddComponent<TextMesh>();
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAlignment.Center;
            textMesh.characterSize = 0.1f;
            textMesh.fontSize = fontSize;
            textMesh.color = color;
            return textMesh;
        }

        private static void CreateInstructionLabel(
            string name,
            string text,
            Vector3 position,
            int fontSize,
            Color color)
        {
            var label = new GameObject(name);
            label.transform.position = position;
            var textMesh = label.AddComponent<TextMesh>();
            textMesh.text = text;
            textMesh.anchor = TextAnchor.MiddleCenter;
            textMesh.alignment = TextAlignment.Center;
            textMesh.characterSize = 0.09f;
            textMesh.fontSize = fontSize;
            textMesh.color = color;
        }

        private static void EnsureFolder(string parentPath, string folderName)
        {
            var candidatePath = parentPath + "/" + folderName;
            if (!AssetDatabase.IsValidFolder(candidatePath))
            {
                AssetDatabase.CreateFolder(parentPath, folderName);
            }
        }

        public static void EnsureEditorBuildScenes()
        {
            EditorBuildSettings.scenes = new[]
            {
                new EditorBuildSettingsScene("Assets/Scenes/Bootstrap.unity", true),
                new EditorBuildSettingsScene(DemoScenePath, true),
            };
        }

        private static Sprite ImportCatSprite()
        {
            var sourcePath = Path.GetFullPath(
                Path.Combine(Application.dataPath, "../../packages/game-world-content/assets-source/characters/cat/base.png")
            );
            if (!File.Exists(sourcePath))
            {
                Debug.LogWarning("Cat base sprite source is missing: " + sourcePath);
                AssetDatabase.ImportAsset(CatSpriteAssetPath, ImportAssetOptions.ForceUpdate);
                return AssetDatabase.LoadAssetAtPath<Sprite>(CatSpriteAssetPath);
            }

            File.Copy(sourcePath, Path.Combine(Application.dataPath, "Characters/Cat/base.png"), true);
            AssetDatabase.ImportAsset(CatSpriteAssetPath, ImportAssetOptions.ForceUpdate);

            var importer = AssetImporter.GetAtPath(CatSpriteAssetPath) as TextureImporter;
            if (importer != null)
            {
                importer.textureType = TextureImporterType.Sprite;
                importer.spriteImportMode = SpriteImportMode.Single;
                importer.alphaIsTransparency = true;
                importer.mipmapEnabled = false;
                importer.filterMode = FilterMode.Bilinear;
                importer.textureCompression = TextureImporterCompression.Uncompressed;
                importer.spritePixelsPerUnit = 150f;
                importer.SaveAndReimport();
            }

            return AssetDatabase.LoadAssetAtPath<Sprite>(CatSpriteAssetPath);
        }

        private static void SetObjectReference(Object target, string propertyName, Object value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.objectReferenceValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetObjectReferenceArray(Object target, string propertyName, IReadOnlyList<Object> values)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.arraySize = values.Count;
            for (var index = 0; index < values.Count; index += 1)
            {
                property.GetArrayElementAtIndex(index).objectReferenceValue = values[index];
            }
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetString(Object target, string propertyName, string value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.stringValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetBool(Object target, string propertyName, bool value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.boolValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetInt(Object target, string propertyName, int value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.intValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetEnum(Object target, string propertyName, int value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.enumValueIndex = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetVector2(Object target, string propertyName, Vector2 value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.vector2Value = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static void SetVector3(Object target, string propertyName, Vector3 value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.vector3Value = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private sealed class DemoMaterials
        {
            public Material Background;
            public Material Inventory;
            public Material Character;
            public Material Apple;
            public Material Star;
            public Material ChestClosed;
            public Material ChestOpen;
            public Material LampOff;
            public Material LampOn;
            public Material Statue;
            public Material Sign;
            public Material Shadow;
        }

        private sealed class DemoPrefabs
        {
            public GameObject InventoryItemView;
            public GameObject Character;
            public GameObject AppleCollectible;
            public GameObject StarCollectible;
            public GameObject ChestTarget;
            public GameObject LampProp;
            public GameObject StatueProp;
        }
    }
}

using System;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class CharacterVariantMigration
{
    private const string BasePrefabPath = "Assets/Characters/Base/CharacterBase.prefab";
    private const string CatPrefabPath = "Assets/Characters/Cat/CatCharacter.prefab";
    private const string AutoRunSessionKey = "ConfusionLab.Grow.CharacterVariantMigration.AutoRun";

    static CharacterVariantMigration()
    {
        EditorApplication.delayCall += TryAutoConvertCatCharacterToVariant;
    }

    [MenuItem("Tools/Characters/Convert Cat Character To Variant")]
    public static void ConvertCatCharacterToVariant()
    {
        if (IsPrefabVariant(CatPrefabPath))
        {
            Debug.Log("CatCharacter is already a prefab variant.");
            return;
        }

        var basePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(BasePrefabPath);
        if (basePrefab == null)
        {
            throw new InvalidOperationException("Could not load base prefab at " + BasePrefabPath);
        }

        var existingCatRoot = PrefabUtility.LoadPrefabContents(CatPrefabPath);
        if (existingCatRoot == null)
        {
            throw new InvalidOperationException("Could not load cat prefab contents at " + CatPrefabPath);
        }

        var previewScene = EditorSceneManager.NewPreviewScene();

        try
        {
            var catRootName = existingCatRoot.name;
            var catMaterial = ResolveCharacterArtMaterial(existingCatRoot);

            var variantRoot = (GameObject)PrefabUtility.InstantiatePrefab(basePrefab, previewScene);
            if (variantRoot == null)
            {
                throw new InvalidOperationException("Could not instantiate base prefab for variant conversion.");
            }

            variantRoot.name = catRootName;
            ApplyCharacterArtMaterial(variantRoot, catMaterial);

            var savedVariant = PrefabUtility.SaveAsPrefabAsset(variantRoot, CatPrefabPath, out var success);
            if (!success || savedVariant == null)
            {
                throw new InvalidOperationException("Unity failed to save CatCharacter as a prefab variant.");
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.ImportAsset(CatPrefabPath, ImportAssetOptions.ForceUpdate);
            Debug.Log("Converted CatCharacter to a prefab variant of CharacterBase.");
        }
        finally
        {
            PrefabUtility.UnloadPrefabContents(existingCatRoot);
            EditorSceneManager.ClosePreviewScene(previewScene);
        }
    }

    private static void TryAutoConvertCatCharacterToVariant()
    {
        if (SessionState.GetBool(AutoRunSessionKey, false))
        {
            return;
        }

        SessionState.SetBool(AutoRunSessionKey, true);

        if (EditorApplication.isPlayingOrWillChangePlaymode)
        {
            return;
        }

        try
        {
            ConvertCatCharacterToVariant();
        }
        catch (Exception exception)
        {
            Debug.LogError("Character variant migration failed: " + exception);
        }
    }

    private static bool IsPrefabVariant(string prefabPath)
    {
        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
        return prefab != null && PrefabUtility.GetPrefabAssetType(prefab) == PrefabAssetType.Variant;
    }

    private static Material ResolveCharacterArtMaterial(GameObject root)
    {
        var renderer = ResolveCharacterArtRenderer(root);
        return renderer != null && renderer.sharedMaterials.Length > 0
            ? renderer.sharedMaterials[0]
            : null;
    }

    private static void ApplyCharacterArtMaterial(GameObject root, Material material)
    {
        var renderer = ResolveCharacterArtRenderer(root);
        if (renderer == null || material == null)
        {
            return;
        }

        var materials = renderer.sharedMaterials;
        if (materials == null || materials.Length == 0)
        {
            renderer.sharedMaterials = new[] { material };
            return;
        }

        materials[0] = material;
        renderer.sharedMaterials = materials;
    }

    private static MeshRenderer ResolveCharacterArtRenderer(GameObject root)
    {
        var characterArt = root.transform.Find("VisualRoot/CharacterArt");
        return characterArt != null ? characterArt.GetComponent<MeshRenderer>() : null;
    }
}

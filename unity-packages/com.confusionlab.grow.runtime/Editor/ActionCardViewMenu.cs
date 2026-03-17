using UnityEditor;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class ActionCardViewMenu
    {
        private const string ActionCardPrefabPath = "Assets/UI/Prefabs/Cards/ui_action_card_sm.prefab";

        [MenuItem("GameObject/ConfusionLab/UI/Action Card", false, 12)]
        private static void CreateActionCard(MenuCommand menuCommand)
        {
            var actionCardObject = InstantiateActionCardPrefab();
            actionCardObject.name = "ActionCard";
            if (menuCommand.context is GameObject parentObject)
            {
                GameObjectUtility.SetParentAndAlign(actionCardObject, parentObject);
            }

            Undo.RegisterCreatedObjectUndo(actionCardObject, "Create Action Card");
            Selection.activeGameObject = actionCardObject;
        }

        [MenuItem("Assets/ConfusionLab/UI/Select Default Action Card Prefab", false, 12)]
        private static void SelectDefaultActionCardPrefabMenu()
        {
            var actionCardPrefab = LoadActionCardPrefab();
            Selection.activeObject = actionCardPrefab;
            EditorGUIUtility.PingObject(actionCardPrefab);
        }

        private static GameObject InstantiateActionCardPrefab()
        {
            return (GameObject)PrefabUtility.InstantiatePrefab(LoadActionCardPrefab());
        }

        private static GameObject LoadActionCardPrefab()
        {
            var actionCardPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ActionCardPrefabPath);
            if (actionCardPrefab == null)
            {
                throw new System.IO.FileNotFoundException(
                    "Action card instances require the authored ui_action_card_sm.prefab. Edit that prefab directly for structural changes.",
                    ActionCardPrefabPath);
            }

            return actionCardPrefab;
        }
    }
}

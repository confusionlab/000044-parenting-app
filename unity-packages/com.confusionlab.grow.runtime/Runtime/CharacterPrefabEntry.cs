using System;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [Serializable]
    public sealed class CharacterPrefabEntry
    {
        [SerializeField] private string characterId = string.Empty;
        [SerializeField] private GameObject prefab;

        public string CharacterId => characterId;
        public GameObject Prefab => prefab;
    }

}

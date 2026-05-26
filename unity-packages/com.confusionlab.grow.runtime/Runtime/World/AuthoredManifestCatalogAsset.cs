using System;
using System.Collections.Generic;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [CreateAssetMenu(menuName = "Grow/Authored Manifest Catalog", fileName = "AuthoredManifestCatalog")]
    public sealed class AuthoredManifestCatalogAsset : ScriptableObject
    {
        public List<AuthoredManifestCharacterRecord> characters = new List<AuthoredManifestCharacterRecord>();
        public List<AuthoredManifestUnlockRecord> unlocks = new List<AuthoredManifestUnlockRecord>();
        public List<AuthoredManifestWorldParameterRecord> exposedWorldParameters = new List<AuthoredManifestWorldParameterRecord>();
    }

    [Serializable]
    public sealed class AuthoredManifestCharacterRecord
    {
        public string id = string.Empty;
        public string name = string.Empty;
        [TextArea] public string description = string.Empty;
        public string kind = "primary";
        public string speechBubbleTone = "sunny";
        public List<AuthoredManifestStringRecord> scriptVariables = new List<AuthoredManifestStringRecord>();
    }

    [Serializable]
    public sealed class AuthoredManifestUnlockRecord
    {
        public string id = string.Empty;
        public string name = string.Empty;
        public string theme = string.Empty;
        public string ownerScopeType = "child";
        public string status = "active";
        public int sortOrder;
        public List<string> requiresUnlockIds = new List<string>();
        public string worldId = string.Empty;
        public List<string> objectIds = new List<string>();
        [TextArea] public string narrativeCopy = string.Empty;
    }

    [Serializable]
    public sealed class AuthoredManifestWorldParameterRecord
    {
        public string key = string.Empty;
        public string label = string.Empty;
        public string valueType = "text";
        public string defaultTextValue = string.Empty;
        public float defaultNumberValue;
        public bool defaultToggleValue;
        public bool exposeToParents = true;
        public string ownerScopeType = "child";
        public List<AuthoredManifestOptionRecord> options = new List<AuthoredManifestOptionRecord>();
        public List<string> prefabIds = new List<string>();
    }

    [Serializable]
    public sealed class AuthoredManifestOptionRecord
    {
        public string value = string.Empty;
        public string label = string.Empty;
    }

    [Serializable]
    public sealed class AuthoredManifestStringRecord
    {
        public string key = string.Empty;
        public string value = string.Empty;
    }
}

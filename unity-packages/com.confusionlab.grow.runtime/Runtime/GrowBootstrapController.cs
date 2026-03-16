using System.IO;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class GrowBootstrapController : MonoBehaviour
    {
        private const string BridgeDirectoryName = "grow-bridge";
        private const string BootstrapFileName = "unity-bootstrap.json";
        private const float BootstrapPollIntervalSeconds = 1f;

        public GrowBootstrapSeed CurrentBootstrap { get; private set; }

        private string bootstrapFilePath = string.Empty;
        private float nextBootstrapPollTime;
        private long lastBootstrapWriteTicks = -1;

        private void Awake()
        {
            gameObject.name = "GrowBootstrap";
            DontDestroyOnLoad(gameObject);
            bootstrapFilePath = Path.Combine(
                Application.persistentDataPath,
                BridgeDirectoryName,
                BootstrapFileName
            );
        }

        private void Start()
        {
            LoadBootstrap();
            GrowNativeBridge.EmitReady();
        }

        private void Update()
        {
            if (Time.unscaledTime < nextBootstrapPollTime)
            {
                return;
            }

            nextBootstrapPollTime = Time.unscaledTime + BootstrapPollIntervalSeconds;
            TryReloadBootstrapIfChanged();
        }

        public void LoadBootstrap()
        {
            if (!File.Exists(bootstrapFilePath))
            {
                Debug.LogError("Grow bootstrap file not found at " + bootstrapFilePath);
                return;
            }

            var json = File.ReadAllText(bootstrapFilePath);
            CurrentBootstrap = JsonUtility.FromJson<GrowBootstrapSeed>(json);

            if (CurrentBootstrap == null)
            {
                Debug.LogError("Failed to parse Grow bootstrap file.");
                return;
            }

            lastBootstrapWriteTicks = File.GetLastWriteTimeUtc(bootstrapFilePath).Ticks;
            Debug.Log("Loaded Grow bootstrap for child " + CurrentBootstrap.childName);
        }

        public void RefreshSnapshot()
        {
            GrowNativeBridge.EmitRefreshSnapshot();
            TryReloadBootstrapIfChanged(force: true);
        }

        public void RequestTicket(string ticketDefinitionId)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitRequestTicket(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ticketDefinitionId
            );
        }

        public void RequestActionCredit(string actionDefinitionId, string noteText = null)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitRequestActionCredit(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                actionDefinitionId,
                noteText
            );
        }

        public void SaveWorldState(
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string contentRevision,
            string stateJson)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitSaveWorldState(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ownerScopeType,
                ownerScopeId,
                worldId,
                contentRevision,
                stateJson
            );
        }

        public void SetWorldParameter(
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            string valueJson)
        {
            if (!HasBootstrap())
            {
                return;
            }

            GrowNativeBridge.EmitSetWorldParameter(
                CurrentBootstrap.familyId,
                CurrentBootstrap.childId,
                ownerScopeType,
                ownerScopeId,
                parameterKey,
                valueJson
            );
        }

        private bool HasBootstrap()
        {
            if (CurrentBootstrap != null)
            {
                return true;
            }

            Debug.LogWarning("Grow bootstrap is not loaded yet.");
            return false;
        }

        private void TryReloadBootstrapIfChanged(bool force = false)
        {
            if (!File.Exists(bootstrapFilePath))
            {
                return;
            }

            var writeTicks = File.GetLastWriteTimeUtc(bootstrapFilePath).Ticks;
            if (!force && writeTicks == lastBootstrapWriteTicks)
            {
                return;
            }

            LoadBootstrap();
        }
    }
}

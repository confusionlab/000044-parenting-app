using System.Collections.Generic;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public sealed class NativeCommandReceiver : MonoBehaviour
    {
        public const string ReceiverObjectName = "GrowNativeCommandReceiver";

        private static NativeCommandReceiver instance;
        private static readonly Queue<string> PendingCommands = new Queue<string>();

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void Initialize()
        {
            EnsureInstance();
        }

        public static void FlushIfPossible()
        {
            EnsureInstance();
            instance?.FlushPendingCommands();
        }

        private static void EnsureInstance()
        {
            if (instance != null)
            {
                return;
            }

            var gameObject = new GameObject(ReceiverObjectName);
            instance = gameObject.AddComponent<NativeCommandReceiver>();
            DontDestroyOnLoad(gameObject);
        }

        public void ReceiveNativeCommand(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return;
            }

            if (BootstrapController.Instance == null)
            {
                PendingCommands.Enqueue(json);
                return;
            }

            BootstrapController.Instance.ReceiveNativeCommand(json);
        }

        private void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(gameObject);
                return;
            }

            instance = this;
            gameObject.name = ReceiverObjectName;
            DontDestroyOnLoad(gameObject);
            FlushPendingCommands();
        }

        private void Update()
        {
            FlushPendingCommands();
        }

        private void FlushPendingCommands()
        {
            if (BootstrapController.Instance == null || PendingCommands.Count == 0)
            {
                return;
            }

            while (PendingCommands.Count > 0)
            {
                BootstrapController.Instance.ReceiveNativeCommand(PendingCommands.Dequeue());
            }
        }
    }
}

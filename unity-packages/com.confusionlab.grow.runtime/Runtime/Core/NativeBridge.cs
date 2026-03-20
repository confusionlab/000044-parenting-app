using System;
using System.Runtime.InteropServices;
using Newtonsoft.Json;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    internal static class NativeBridge
    {
#if UNITY_IOS && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void GrowKidsSendEvent(string json);
#endif

        public static void EmitReady()
        {
            Emit(new
            {
                kind = "ready",
                payload = new
                {
                    unityVersion = Application.unityVersion,
                },
            });
        }

        public static void EmitRequestTicket(string familyId, string childId, string ticketDefinitionId)
        {
            Emit(new
            {
                kind = "request_ticket",
                payload = new
                {
                    familyId,
                    childId,
                    ticketDefinitionId,
                },
            });
        }

        public static void EmitRequestActionCredit(string familyId, string childId, string actionDefinitionId, string noteText)
        {
            Emit(new
            {
                kind = "request_action_credit",
                payload = new
                {
                    familyId,
                    childId,
                    actionDefinitionId,
                    noteText,
                },
            });
        }

        public static void EmitOpenMenu()
        {
            Emit(new
            {
                kind = "open_menu",
                payload = new { },
            });
        }

        public static void EmitRefreshSnapshot()
        {
            Emit(new
            {
                kind = "refresh_snapshot",
                payload = new { },
            });
        }

        public static void EmitGenerateAiBeatLine(string requestId, string familyId, string prompt, AiBeatContextPayload context)
        {
            Emit(new
            {
                kind = "generate_ai_beat_line",
                payload = new
                {
                    requestId,
                    familyId,
                    prompt,
                    context,
                },
            });
        }

        private static void Emit(object payload)
        {
            var json = JsonConvert.SerializeObject(payload);
#if UNITY_IOS && !UNITY_EDITOR
            GrowKidsSendEvent(json);
#else
            Debug.Log("[NativeBridge] " + json);
#endif
        }
    }
}

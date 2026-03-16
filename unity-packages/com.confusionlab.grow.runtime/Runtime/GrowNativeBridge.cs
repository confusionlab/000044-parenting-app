using System;
using System.Runtime.InteropServices;
using Newtonsoft.Json;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    internal static class GrowNativeBridge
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

        public static void EmitSaveWorldState(
            string familyId,
            string childId,
            string ownerScopeType,
            string ownerScopeId,
            string worldId,
            string contentRevision,
            string stateJson)
        {
            Emit(new
            {
                kind = "save_world_state",
                payload = new
                {
                    familyId,
                    childId,
                    ownerScopeType,
                    ownerScopeId,
                    worldId,
                    contentRevision,
                    stateJson = stateJson ?? "{}",
                },
            });
        }

        public static void EmitSetWorldParameter(
            string familyId,
            string childId,
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            string valueJson)
        {
            Emit(new
            {
                kind = "set_world_parameter",
                payload = new
                {
                    familyId,
                    childId,
                    ownerScopeType,
                    ownerScopeId,
                    parameterKey,
                    valueJson = valueJson ?? "null",
                },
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

        private static void Emit(object payload)
        {
            var json = JsonConvert.SerializeObject(payload);
#if UNITY_IOS && !UNITY_EDITOR
            GrowKidsSendEvent(json);
#else
            Debug.Log("[GrowNativeBridge] " + json);
#endif
        }
    }
}

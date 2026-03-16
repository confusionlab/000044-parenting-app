using System;
using System.Runtime.InteropServices;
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
            Emit("{\"kind\":\"ready\",\"payload\":{}}");
        }

        public static void EmitRequestTicket(string familyId, string childId, string ticketDefinitionId)
        {
            var json =
                "{\"kind\":\"request_ticket\",\"payload\":{\"familyId\":\"" + Escape(familyId) +
                "\",\"childId\":\"" + Escape(childId) +
                "\",\"ticketDefinitionId\":\"" + Escape(ticketDefinitionId) + "\"}}";
            Emit(json);
        }

        public static void EmitRequestActionCredit(string familyId, string childId, string actionDefinitionId, string noteText)
        {
            var noteSegment = noteText == null
                ? "\"noteText\":null"
                : "\"noteText\":\"" + Escape(noteText) + "\"";
            var json =
                "{\"kind\":\"request_action_credit\",\"payload\":{\"familyId\":\"" + Escape(familyId) +
                "\",\"childId\":\"" + Escape(childId) +
                "\",\"actionDefinitionId\":\"" + Escape(actionDefinitionId) + "\"," +
                noteSegment + "}}";
            Emit(json);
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
            var json =
                "{\"kind\":\"save_world_state\",\"payload\":{\"familyId\":\"" + Escape(familyId) +
                "\",\"childId\":\"" + Escape(childId) +
                "\",\"ownerScopeType\":\"" + Escape(ownerScopeType) +
                "\",\"ownerScopeId\":\"" + Escape(ownerScopeId) +
                "\",\"worldId\":\"" + Escape(worldId) +
                "\",\"contentRevision\":\"" + Escape(contentRevision) +
                "\",\"stateJson\":" + WrapJsonString(stateJson) + "}}";
            Emit(json);
        }

        public static void EmitSetWorldParameter(
            string familyId,
            string childId,
            string ownerScopeType,
            string ownerScopeId,
            string parameterKey,
            string valueJson)
        {
            var json =
                "{\"kind\":\"set_world_parameter\",\"payload\":{\"familyId\":\"" + Escape(familyId) +
                "\",\"childId\":\"" + Escape(childId) +
                "\",\"ownerScopeType\":\"" + Escape(ownerScopeType) +
                "\",\"ownerScopeId\":\"" + Escape(ownerScopeId) +
                "\",\"parameterKey\":\"" + Escape(parameterKey) +
                "\",\"valueJson\":" + WrapJsonString(valueJson) + "}}";
            Emit(json);
        }

        public static void EmitRefreshSnapshot()
        {
            Emit("{\"kind\":\"refresh_snapshot\",\"payload\":{}}");
        }

        private static void Emit(string json)
        {
#if UNITY_IOS && !UNITY_EDITOR
            GrowKidsSendEvent(json);
#else
            Debug.Log("[GrowNativeBridge] " + json);
#endif
        }

        private static string WrapJsonString(string value)
        {
            return "\"" + Escape(value ?? string.Empty) + "\"";
        }

        private static string Escape(string value)
        {
            return (value ?? string.Empty)
                .Replace("\\", "\\\\")
                .Replace("\"", "\\\"")
                .Replace("\n", "\\n")
                .Replace("\r", "\\r")
                .Replace("\t", "\\t");
        }
    }
}

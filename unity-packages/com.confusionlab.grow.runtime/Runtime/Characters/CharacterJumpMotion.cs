using System;
using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [Serializable]
    public sealed class CharacterJumpMotionSettings
    {
        [SerializeField] private float followDelayMs = 70f;
        [SerializeField] private float betweenJumpDelayMs = 36f;
        [SerializeField] private float settleDistanceUnits = 0.05f;
        [SerializeField] private float maxJumpDistanceUnits = 2.65f;
        [SerializeField] private float minJumpDurationMs = 280f;
        [SerializeField] private float maxJumpDurationMs = 460f;
        [SerializeField] private float jumpDurationPerUnit = 115f;
        [SerializeField] private float minJumpHeightUnits = 0.18f;
        [SerializeField] private float maxJumpHeightUnits = 0.72f;
        [SerializeField] private float jumpHeightPerUnit = 0.17f;
        [SerializeField] private float anticipationFraction = 0.14f;
        [SerializeField] private float landingFraction = 0.18f;
        [SerializeField] private float anticipationPullbackUnits = 0.08f;
        [SerializeField] private float arcCurve = 0.92f;
        [SerializeField] private float contactSquash = 0.2f;
        [SerializeField] private float contactStretch = 0.16f;
        [SerializeField] private float airborneStretch = 0.14f;
        [SerializeField] private float leanDegrees = 7f;
        [SerializeField] private float shadowScaleDrop = 0.3f;
        [SerializeField] private float shadowOpacityDrop = 0.11f;

        public float FollowDelayMs => followDelayMs;
        public float BetweenJumpDelayMs => betweenJumpDelayMs;
        public float SettleDistanceUnits => Mathf.Max(0f, settleDistanceUnits);
        public float MaxJumpDistanceUnits => Mathf.Max(0.01f, maxJumpDistanceUnits);
        public float MinJumpDurationMs => Mathf.Max(1f, minJumpDurationMs);
        public float MaxJumpDurationMs => Mathf.Max(MinJumpDurationMs, maxJumpDurationMs);
        public float JumpDurationPerUnit => Mathf.Max(1f, jumpDurationPerUnit);
        public float MinJumpHeightUnits => Mathf.Max(0f, minJumpHeightUnits);
        public float MaxJumpHeightUnits => Mathf.Max(MinJumpHeightUnits, maxJumpHeightUnits);
        public float JumpHeightPerUnit => Mathf.Max(0f, jumpHeightPerUnit);
        public float AnticipationFraction => Mathf.Clamp01(anticipationFraction);
        public float LandingFraction => Mathf.Clamp01(landingFraction);
        public float AnticipationPullbackUnits => Mathf.Max(0f, anticipationPullbackUnits);
        public float ArcCurve => Mathf.Max(0.01f, arcCurve);
        public float ContactSquash => Mathf.Max(0f, contactSquash);
        public float ContactStretch => Mathf.Max(0f, contactStretch);
        public float AirborneStretch => Mathf.Max(0f, airborneStretch);
        public float LeanDegrees => leanDegrees;
        public float ShadowScaleDrop => Mathf.Max(0f, shadowScaleDrop);
        public float ShadowOpacityDrop => Mathf.Max(0f, shadowOpacityDrop);
    }

    public readonly struct CharacterJumpSpec
    {
        public CharacterJumpSpec(
            Vector2 start,
            Vector2 end,
            Vector2 heading,
            float distanceUnits,
            float durationMs,
            float jumpHeightUnits)
        {
            Start = start;
            End = end;
            Heading = heading;
            DistanceUnits = distanceUnits;
            DurationMs = durationMs;
            JumpHeightUnits = jumpHeightUnits;
        }

        public Vector2 Start { get; }
        public Vector2 End { get; }
        public Vector2 Heading { get; }
        public float DistanceUnits { get; }
        public float DurationMs { get; }
        public float JumpHeightUnits { get; }
    }

    public readonly struct CharacterPose
    {
        public CharacterPose(
            Vector2 position,
            float liftUnits,
            float scaleX,
            float scaleY,
            float rotationDeg,
            float shadowScale,
            float shadowOpacity)
        {
            Position = position;
            LiftUnits = liftUnits;
            ScaleX = scaleX;
            ScaleY = scaleY;
            RotationDeg = rotationDeg;
            ShadowScale = shadowScale;
            ShadowOpacity = shadowOpacity;
        }

        public Vector2 Position { get; }
        public float LiftUnits { get; }
        public float ScaleX { get; }
        public float ScaleY { get; }
        public float RotationDeg { get; }
        public float ShadowScale { get; }
        public float ShadowOpacity { get; }
    }

    public static class CharacterJumpMotion
    {
        public static CharacterPose CreateGroundedPose(Vector2 position)
        {
            return new CharacterPose(
                position,
                0f,
                1f,
                1f,
                0f,
                1f,
                0.18f
            );
        }

        public static CharacterJumpSpec? PlanJump(
            Vector2 start,
            Vector2 target,
            CharacterJumpMotionSettings config)
        {
            var dx = target.x - start.x;
            var dy = target.y - start.y;
            var distanceUnits = Mathf.Sqrt(dx * dx + dy * dy);

            if (distanceUnits <= config.SettleDistanceUnits)
            {
                return null;
            }

            var travelDistanceUnits = ResolveEvenTravelDistance(distanceUnits, config.MaxJumpDistanceUnits);
            var travelProgress = travelDistanceUnits / distanceUnits;
            var heading = distanceUnits <= 0.0001f
                ? Vector2.zero
                : new Vector2(dx / distanceUnits, dy / distanceUnits);
            var durationMs = Mathf.Clamp(
                travelDistanceUnits * config.JumpDurationPerUnit,
                config.MinJumpDurationMs,
                config.MaxJumpDurationMs
            );
            var jumpHeightUnits = Mathf.Clamp(
                config.MinJumpHeightUnits + travelDistanceUnits * config.JumpHeightPerUnit,
                config.MinJumpHeightUnits,
                config.MaxJumpHeightUnits
            );

            return new CharacterJumpSpec(
                start,
                new Vector2(
                    start.x + dx * travelProgress,
                    start.y + dy * travelProgress
                ),
                heading,
                travelDistanceUnits,
                durationMs,
                jumpHeightUnits
            );
        }

        private static float ResolveEvenTravelDistance(float distanceUnits, float baseJumpDistanceUnits)
        {
            if (distanceUnits <= baseJumpDistanceUnits)
            {
                return distanceUnits;
            }

            var lowerCount = Mathf.Max(1, Mathf.FloorToInt(distanceUnits / baseJumpDistanceUnits));
            var upperCount = Mathf.Max(lowerCount, Mathf.CeilToInt(distanceUnits / baseJumpDistanceUnits));
            var chosenCount = ChooseCloserJumpCount(distanceUnits, baseJumpDistanceUnits, lowerCount, upperCount);
            return distanceUnits / Mathf.Max(1, chosenCount);
        }

        private static int ChooseCloserJumpCount(
            float distanceUnits,
            float baseJumpDistanceUnits,
            int lowerCount,
            int upperCount)
        {
            if (lowerCount == upperCount)
            {
                return lowerCount;
            }

            var lowerJumpDistance = distanceUnits / lowerCount;
            var upperJumpDistance = distanceUnits / upperCount;
            var lowerDifference = Mathf.Abs(lowerJumpDistance - baseJumpDistanceUnits);
            var upperDifference = Mathf.Abs(upperJumpDistance - baseJumpDistanceUnits);

            if (lowerDifference < upperDifference)
            {
                return lowerCount;
            }

            if (upperDifference < lowerDifference)
            {
                return upperCount;
            }

            if (upperJumpDistance <= baseJumpDistanceUnits && lowerJumpDistance > baseJumpDistanceUnits)
            {
                return upperCount;
            }

            return lowerCount;
        }

        public static CharacterPose GetJumpPose(
            CharacterJumpSpec jump,
            float elapsedMs,
            CharacterJumpMotionSettings config)
        {
            var rawProgress = jump.DurationMs <= 0f
                ? 1f
                : Clamp01(elapsedMs / jump.DurationMs);
            GetNormalizedContactFractions(config, out var anticipationEnd, out var landingStart);

            if (rawProgress < anticipationEnd)
            {
                var phaseProgress = anticipationEnd <= 0f ? 1f : rawProgress / anticipationEnd;
                var pullback = Smootherstep(phaseProgress) * config.AnticipationPullbackUnits;
                var contact = PhasePulse(phaseProgress);
                return new CharacterPose(
                    new Vector2(
                        jump.Start.x - jump.Heading.x * pullback,
                        jump.Start.y - jump.Heading.y * pullback
                    ),
                    0f,
                    1f + contact * config.ContactSquash,
                    1f - contact * config.ContactStretch,
                    -jump.Heading.x * config.LeanDegrees * contact * 0.5f,
                    1f,
                    0.18f
                );
            }

            if (rawProgress >= landingStart)
            {
                var phaseProgress = landingStart >= 1f ? 1f : (rawProgress - landingStart) / (1f - landingStart);
                var contact = PhasePulse(phaseProgress);
                return new CharacterPose(
                    jump.End,
                    0f,
                    1f + contact * config.ContactSquash,
                    1f - contact * config.ContactStretch,
                    jump.Heading.x * config.LeanDegrees * contact * 0.35f,
                    1f,
                    0.18f
                );
            }

            var flightProgress = (rawProgress - anticipationEnd) / Mathf.Max(0.0001f, landingStart - anticipationEnd);
            var travelProgress = Smootherstep(flightProgress);
            var arcProgress = Mathf.Sin(flightProgress * Mathf.PI);
            var arc = Mathf.Pow(arcProgress, config.ArcCurve);
            var stretch = arcProgress;
            var position = new Vector2(
                Mathf.Lerp(jump.Start.x, jump.End.x, travelProgress),
                Mathf.Lerp(jump.Start.y, jump.End.y, travelProgress)
            );

            return new CharacterPose(
                position,
                jump.JumpHeightUnits * arc,
                1f - stretch * config.AirborneStretch * 0.6f,
                1f + stretch * config.AirborneStretch,
                jump.Heading.x * config.LeanDegrees * Mathf.Sin((flightProgress - 0.15f) * Mathf.PI) * stretch,
                1f - stretch * config.ShadowScaleDrop,
                Mathf.Clamp(
                    0.18f - stretch * config.ShadowOpacityDrop,
                    0.05f,
                    0.18f
                )
            );
        }

        private static void GetNormalizedContactFractions(
            CharacterJumpMotionSettings config,
            out float anticipationEnd,
            out float landingStart)
        {
            var anticipation = config.AnticipationFraction;
            var landing = config.LandingFraction;
            var contactTotal = anticipation + landing;

            if (contactTotal > 0.72f)
            {
                var scale = 0.72f / contactTotal;
                anticipation *= scale;
                landing *= scale;
            }

            anticipationEnd = anticipation;
            landingStart = 1f - landing;
        }

        private static float Clamp01(float value)
        {
            return Mathf.Clamp01(value);
        }

        private static float Smootherstep(float progress)
        {
            var t = Clamp01(progress);
            return t * t * t * (t * (t * 6f - 15f) + 10f);
        }

        private static float PhasePulse(float progress)
        {
            return Mathf.Sin(Clamp01(progress) * Mathf.PI);
        }
    }
}

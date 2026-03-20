using System;
using UnityEngine;
using UnityEngine.Events;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterMover2D : MonoBehaviour
    {
        private static readonly int ColorPropertyId = Shader.PropertyToID("_Color");
        private static readonly int BaseColorPropertyId = Shader.PropertyToID("_BaseColor");

        [Serializable]
        public sealed class Vector3Event : UnityEvent<Vector3> { }

        public static CharacterMover2D Instance { get; private set; }

        [SerializeField] private Transform visualRoot;
        [SerializeField] private Transform shadowRoot;
        [SerializeField] private Renderer[] shadowRenderers = Array.Empty<Renderer>();
        [SerializeField] private PersistedPosition2D persistedPosition;
        [SerializeField] private bool clampX = true;
        [SerializeField] private Vector2 xRange = new Vector2(-5.1f, 5.1f);
        [SerializeField] private bool clampY = true;
        [SerializeField] private Vector2 yRange = new Vector2(-2.5f, 2.5f);
        [SerializeField] private bool savePositionOnSettle = true;
        [SerializeField] private CharacterJumpMotionSettings motion = new CharacterJumpMotionSettings();
        [SerializeField] private Sprite tapIndicatorSprite;
        [SerializeField] private float tapIndicatorDurationSeconds = 0.28f;
        [SerializeField] private Vector2 tapIndicatorSizeUnits = new Vector2(0.7f, 0.7f);
        [SerializeField] private Vector3 tapIndicatorOffset = new Vector3(0f, 0.04f, 0f);
        [SerializeField] private Sprite destinationIndicatorSprite;
        [SerializeField] private Vector2 destinationIndicatorSizeUnits = new Vector2(0.8f, 0.8f);
        [SerializeField] private Vector3 destinationIndicatorOffset = new Vector3(0f, 0.04f, 0f);
        [SerializeField] private int indicatorSortingOrder = 20;
        [SerializeField] private float tapPulseDurationSeconds = 0.22f;
        [SerializeField] private float tapPulseWidthScale = 0.06f;
        [SerializeField] private float tapPulseHeightScale = 0.08f;
        [SerializeField] private float talkPulseDurationSeconds = 0.22f;
        [SerializeField] private float talkPulseWidthScale = 0.06f;
        [SerializeField] private float talkPulseHeightScale = 0.08f;
        [SerializeField] private float talkPulseRotationDegrees = 5f;
        [SerializeField] private float emoteGroundingFactor = 0.12f;
        [SerializeField] private Vector3Event onMoveSettled = new Vector3Event();

        private Vector2 currentGroundPosition;
        private Vector2 targetGroundPosition;
        private Vector3 visualBaseLocalPosition = Vector3.zero;
        private Vector3 shadowBaseLocalPosition = Vector3.zero;
        private Vector3 visualBaseScale = Vector3.one;
        private Vector3 shadowBaseScale = Vector3.one;
        private float facingSign = 1f;
        private float nextJumpStartTime;
        private bool hasPendingJump;
        private ActiveJump? activeJump;
        private PulseState tapPulse;
        private PulseState talkPulse;
        private bool talkPulseLoopRequested;
        private Color[] shadowBaseColors = Array.Empty<Color>();
        private IndicatorState tapIndicator;
        private IndicatorState destinationIndicator;

        public Vector3 GroundPosition => transform.position;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Debug.LogWarning("Multiple CharacterMover2D instances detected. Using the latest one.");
            }

            Instance = this;

            if (visualRoot == null)
            {
                visualRoot = transform;
            }

            if (shadowRoot == null)
            {
                shadowRoot = transform;
            }

            if (persistedPosition == null)
            {
                persistedPosition = GetComponent<PersistedPosition2D>();
            }

            visualBaseScale = visualRoot.localScale;
            visualBaseLocalPosition = visualRoot.localPosition;
            shadowBaseScale = shadowRoot.localScale;
            shadowBaseLocalPosition = shadowRoot.localPosition;
            shadowBaseColors = CaptureShadowColors();
            SnapToTransform();
        }

        private void OnEnable()
        {
            SnapToTransform();
        }

        private void Start()
        {
            SnapToTransform();
        }

        private void Update()
        {
            UpdatePulse(ref tapPulse, tapPulseDurationSeconds);
            UpdateTalkPulse();

            if (activeJump.HasValue)
            {
                UpdateActiveJump();
                return;
            }

            var remainingDistance = Vector2.Distance(currentGroundPosition, targetGroundPosition);
            if (!hasPendingJump || remainingDistance <= motion.SettleDistanceUnits)
            {
                ApplyPose(CharacterJumpMotion.CreateGroundedPose(currentGroundPosition));
                return;
            }

            if (Time.unscaledTime < nextJumpStartTime)
            {
                ApplyPose(CharacterJumpMotion.CreateGroundedPose(currentGroundPosition));
                return;
            }

            StartNextJump();
        }

        private void OnDisable()
        {
            activeJump = null;
            hasPendingJump = false;
            tapPulse = default;
            talkPulse = default;
            talkPulseLoopRequested = false;
            HideIndicator(ref tapIndicator);
            HideIndicator(ref destinationIndicator);
        }

        private void OnDestroy()
        {
            if (Instance == this)
            {
                Instance = null;
            }
        }

        public void SnapToTransform()
        {
            var currentPosition = ClampToBounds(new Vector2(transform.position.x, transform.position.y));
            currentGroundPosition = currentPosition;
            targetGroundPosition = currentPosition;
            activeJump = null;
            hasPendingJump = false;
            HideIndicator(ref destinationIndicator);
            ApplyPose(CharacterJumpMotion.CreateGroundedPose(currentPosition));
        }

        public void MoveTo(Vector3 worldPosition, bool immediate = false)
        {
            var nextTarget = ClampToBounds(new Vector2(worldPosition.x, worldPosition.y));
            targetGroundPosition = nextTarget;

            if (immediate)
            {
                currentGroundPosition = nextTarget;
                activeJump = null;
                hasPendingJump = false;
                HideIndicator(ref destinationIndicator);
                ApplyPose(CharacterJumpMotion.CreateGroundedPose(nextTarget));
                PersistSettledPosition();
                return;
            }

            if (!activeJump.HasValue && Vector2.Distance(currentGroundPosition, nextTarget) <= motion.SettleDistanceUnits)
            {
                FinishMovementAt(nextTarget);
                return;
            }

            ShowDestinationIndicator(nextTarget);
            hasPendingJump = true;
            nextJumpStartTime = Time.unscaledTime + motion.FollowDelayMs / 1000f;
        }

        public void ApplyBounds(bool nextClampX, Vector2 nextXRange, bool nextClampY, Vector2 nextYRange)
        {
            clampX = nextClampX;
            xRange = nextXRange;
            clampY = nextClampY;
            yRange = nextYRange;
        }

        public void TriggerTapPulse()
        {
            QueuePulse(ref tapPulse, tapPulseDurationSeconds);
        }

        public void ShowTapIndicator(Vector3 worldPosition)
        {
            if (tapIndicatorSprite == null || tapIndicatorDurationSeconds <= 0f)
            {
                HideIndicator(ref tapIndicator);
                return;
            }

            tapIndicator.IsVisible = true;
            tapIndicator.HideAtTime = Time.unscaledTime + tapIndicatorDurationSeconds;
            tapIndicator.WorldPosition = new Vector3(worldPosition.x, worldPosition.y, transform.position.z);
            RefreshIndicator(ref tapIndicator, tapIndicatorSprite, tapIndicatorSizeUnits, tapIndicatorOffset, "TapIndicator");
        }

        public void QueueTalkPulse(int count = 1)
        {
            SetTalkPulseLoopRequested(count > 0);
        }

        public void ClearQueuedTalkPulses()
        {
            SetTalkPulseLoopRequested(false);
        }

        public void SetTalkPulseLoopRequested(bool isRequested)
        {
            talkPulseLoopRequested = isRequested;
            if (talkPulseLoopRequested && !talkPulse.IsActive)
            {
                StartNextPulse(ref talkPulse, talkPulseDurationSeconds);
            }
        }

        private void StartNextJump()
        {
            var jump = CharacterJumpMotion.PlanJump(currentGroundPosition, targetGroundPosition, motion);
            if (!jump.HasValue)
            {
                FinishMovementAt(currentGroundPosition);
                return;
            }

            if (Mathf.Abs(jump.Value.Heading.x) > 0.001f)
            {
                facingSign = Mathf.Sign(jump.Value.Heading.x);
            }

            activeJump = new ActiveJump
            {
                Spec = jump.Value,
                StartTime = Time.unscaledTime
            };
        }

        private void UpdateActiveJump()
        {
            if (!activeJump.HasValue)
            {
                return;
            }

            var jump = activeJump.Value;
            var elapsedMs = (Time.unscaledTime - jump.StartTime) * 1000f;
            var pose = CharacterJumpMotion.GetJumpPose(jump.Spec, elapsedMs, motion);
            ApplyPose(pose);

            if (elapsedMs < jump.Spec.DurationMs)
            {
                return;
            }

            var settled = ClampToBounds(jump.Spec.End);
            activeJump = null;
            currentGroundPosition = settled;
            ApplyPose(CharacterJumpMotion.CreateGroundedPose(settled));

            if (Vector2.Distance(currentGroundPosition, targetGroundPosition) <= motion.SettleDistanceUnits)
            {
                FinishMovementAt(currentGroundPosition);
                return;
            }

            hasPendingJump = true;
            nextJumpStartTime = Time.unscaledTime + motion.BetweenJumpDelayMs / 1000f;
        }

        private void FinishMovementAt(Vector2 settledPosition)
        {
            hasPendingJump = false;
            targetGroundPosition = settledPosition;
            currentGroundPosition = settledPosition;
            HideIndicator(ref destinationIndicator);
            ApplyPose(CharacterJumpMotion.CreateGroundedPose(settledPosition));
            PersistSettledPosition();
            onMoveSettled?.Invoke(new Vector3(settledPosition.x, settledPosition.y, transform.position.z));
        }

        private void PersistSettledPosition()
        {
            if (!savePositionOnSettle || persistedPosition == null)
            {
                return;
            }

            persistedPosition.SaveCurrentPosition();
        }

        private void ApplyPose(CharacterPose pose)
        {
            transform.position = new Vector3(
                pose.Position.x,
                pose.Position.y,
                transform.position.z
            );

            if (visualRoot != null)
            {
                var emoteScale = EvaluateCombinedEmoteScale();
                var emoteGroundingOffset = EvaluateCombinedEmoteGroundingOffset(emoteScale.y);
                var talkRotationOffset = EvaluateTalkPulseRotation();
                visualRoot.localPosition = visualBaseLocalPosition + new Vector3(0f, pose.LiftUnits + emoteGroundingOffset, 0f);
                visualRoot.localRotation = Quaternion.Euler(0f, 0f, pose.RotationDeg + talkRotationOffset);
                visualRoot.localScale = new Vector3(
                    visualBaseScale.x * pose.ScaleX * emoteScale.x * (Mathf.Abs(facingSign) < 0.001f ? 1f : facingSign),
                    visualBaseScale.y * pose.ScaleY * emoteScale.y,
                    visualBaseScale.z
                );
            }

            if (shadowRoot != null)
            {
                shadowRoot.localPosition = shadowBaseLocalPosition;
                shadowRoot.localRotation = Quaternion.identity;
                shadowRoot.localScale = new Vector3(
                    shadowBaseScale.x * pose.ShadowScale,
                    shadowBaseScale.y * pose.ShadowScale,
                    shadowBaseScale.z
                );
            }

            for (var index = 0; index < shadowRenderers.Length; index += 1)
            {
                var renderer = shadowRenderers[index];
                if (renderer == null)
                {
                    continue;
                }

                var nextColor = index < shadowBaseColors.Length
                    ? shadowBaseColors[index]
                    : ResolveRendererColor(renderer);
                nextColor.a = pose.ShadowOpacity;
                ApplyRendererColor(renderer, nextColor);
            }

            UpdateIndicators();
        }

        private Vector2 ClampToBounds(Vector2 candidate)
        {
            return new Vector2(
                clampX ? Mathf.Clamp(candidate.x, xRange.x, xRange.y) : candidate.x,
                clampY ? Mathf.Clamp(candidate.y, yRange.x, yRange.y) : candidate.y
            );
        }

        private Color[] CaptureShadowColors()
        {
            if (shadowRenderers == null || shadowRenderers.Length == 0)
            {
                return Array.Empty<Color>();
            }

            var colors = new Color[shadowRenderers.Length];
            for (var index = 0; index < shadowRenderers.Length; index += 1)
            {
                colors[index] = shadowRenderers[index] != null
                    ? ResolveRendererColor(shadowRenderers[index])
                    : Color.black;
            }

            return colors;
        }

        private static Color ResolveRendererColor(Renderer renderer)
        {
            if (renderer is SpriteRenderer spriteRenderer)
            {
                return spriteRenderer.color;
            }

            if (renderer.material == null)
            {
                return Color.black;
            }

            if (renderer.material.HasProperty(ColorPropertyId))
            {
                return renderer.material.GetColor(ColorPropertyId);
            }

            if (renderer.material.HasProperty(BaseColorPropertyId))
            {
                return renderer.material.GetColor(BaseColorPropertyId);
            }

            return Color.black;
        }

        private static void ApplyRendererColor(Renderer renderer, Color color)
        {
            if (renderer is SpriteRenderer spriteRenderer)
            {
                spriteRenderer.color = color;
                return;
            }

            if (renderer.material == null)
            {
                return;
            }

            if (renderer.material.HasProperty(ColorPropertyId))
            {
                renderer.material.SetColor(ColorPropertyId, color);
                return;
            }

            if (renderer.material.HasProperty(BaseColorPropertyId))
            {
                renderer.material.SetColor(BaseColorPropertyId, color);
            }
        }

        private void QueuePulse(ref PulseState pulse, float durationSeconds)
        {
            pulse.QueuedCount += 1;
            if (!pulse.IsActive)
            {
                StartNextPulse(ref pulse, durationSeconds);
            }
        }

        private void UpdatePulse(ref PulseState pulse, float durationSeconds)
        {
            if (!pulse.IsActive)
            {
                return;
            }

            pulse.ElapsedSeconds += Time.unscaledDeltaTime;
            if (pulse.ElapsedSeconds < durationSeconds)
            {
                return;
            }

            pulse.IsActive = false;
            pulse.ElapsedSeconds = durationSeconds;

            if (pulse.QueuedCount > 0)
            {
                StartNextPulse(ref pulse, durationSeconds);
            }
        }

        private void UpdateTalkPulse()
        {
            if (!talkPulse.IsActive)
            {
                if (talkPulseLoopRequested)
                {
                    StartNextPulse(ref talkPulse, talkPulseDurationSeconds);
                }

                return;
            }

            talkPulse.ElapsedSeconds += Time.unscaledDeltaTime;
            if (talkPulseDurationSeconds <= 0f)
            {
                talkPulse.IsActive = false;
                talkPulse.ElapsedSeconds = 0f;
                return;
            }

            if (talkPulse.ElapsedSeconds < talkPulseDurationSeconds)
            {
                return;
            }

            if (talkPulseLoopRequested)
            {
                talkPulse.ElapsedSeconds = Mathf.Repeat(talkPulse.ElapsedSeconds, talkPulseDurationSeconds);
                return;
            }

            talkPulse.IsActive = false;
            talkPulse.ElapsedSeconds = talkPulseDurationSeconds;
        }

        private static void StartNextPulse(ref PulseState pulse, float durationSeconds)
        {
            pulse.IsActive = true;
            pulse.ElapsedSeconds = 0f;
            pulse.QueuedCount = Mathf.Max(0, pulse.QueuedCount - 1);

            if (durationSeconds <= 0f)
            {
                pulse.IsActive = false;
                pulse.ElapsedSeconds = 0f;
            }
        }

        private Vector2 EvaluateCombinedEmoteScale()
        {
            var tapScale = EvaluatePulseScale(tapPulse, tapPulseDurationSeconds, tapPulseWidthScale, tapPulseHeightScale);
            var talkScale = EvaluatePulseScale(talkPulse, talkPulseDurationSeconds, talkPulseWidthScale, talkPulseHeightScale);
            return new Vector2(tapScale.x * talkScale.x, tapScale.y * talkScale.y);
        }

        private float EvaluateCombinedEmoteGroundingOffset(float combinedScaleY)
        {
            return (1f - combinedScaleY) * visualBaseScale.y * emoteGroundingFactor;
        }

        private static Vector2 EvaluatePulseScale(PulseState pulse, float durationSeconds, float widthAmount, float heightAmount)
        {
            if (!pulse.IsActive || durationSeconds <= 0f)
            {
                return Vector2.one;
            }

            var progress = Mathf.Clamp01(pulse.ElapsedSeconds / durationSeconds);
            var squashPhase = Mathf.Clamp01(progress / 0.42f);
            var releasePhase = Mathf.Clamp01((progress - 0.24f) / 0.76f);

            var squashWeight = Mathf.Sin(squashPhase * Mathf.PI * 0.5f);
            var releaseWeight = Mathf.Sin(releasePhase * Mathf.PI);

            var scaleX = 1f + (squashWeight * widthAmount) - (releaseWeight * widthAmount * 0.28f);
            var scaleY = 1f - (squashWeight * heightAmount) + (releaseWeight * heightAmount * 0.18f);
            return new Vector2(scaleX, scaleY);
        }

        private float EvaluateTalkPulseRotation()
        {
            if (!talkPulse.IsActive || talkPulseDurationSeconds <= 0f || Mathf.Abs(talkPulseRotationDegrees) <= Mathf.Epsilon)
            {
                return 0f;
            }

            var progress = Mathf.Clamp01(talkPulse.ElapsedSeconds / talkPulseDurationSeconds);
            return Mathf.Sin(progress * Mathf.PI * 2f) * talkPulseRotationDegrees;
        }

        private void ShowDestinationIndicator(Vector2 groundPosition)
        {
            if (destinationIndicatorSprite == null)
            {
                HideIndicator(ref destinationIndicator);
                return;
            }

            destinationIndicator.IsVisible = true;
            destinationIndicator.HideAtTime = float.PositiveInfinity;
            destinationIndicator.WorldPosition = new Vector3(groundPosition.x, groundPosition.y, transform.position.z);
            RefreshIndicator(
                ref destinationIndicator,
                destinationIndicatorSprite,
                destinationIndicatorSizeUnits,
                destinationIndicatorOffset,
                "DestinationIndicator"
            );
        }

        private void UpdateIndicators()
        {
            UpdateIndicatorLifetime(ref tapIndicator);
            UpdateIndicatorVisual(ref tapIndicator, tapIndicatorSprite, tapIndicatorSizeUnits, tapIndicatorOffset, "TapIndicator");
            UpdateIndicatorVisual(
                ref destinationIndicator,
                destinationIndicatorSprite,
                destinationIndicatorSizeUnits,
                destinationIndicatorOffset,
                "DestinationIndicator"
            );
        }

        private void UpdateIndicatorLifetime(ref IndicatorState indicator)
        {
            if (!indicator.IsVisible || float.IsInfinity(indicator.HideAtTime))
            {
                return;
            }

            if (Time.unscaledTime >= indicator.HideAtTime)
            {
                HideIndicator(ref indicator);
            }
        }

        private void UpdateIndicatorVisual(
            ref IndicatorState indicator,
            Sprite sprite,
            Vector2 sizeUnits,
            Vector3 offset,
            string childName)
        {
            if (!indicator.IsVisible || sprite == null)
            {
                HideIndicator(ref indicator);
                return;
            }

            RefreshIndicator(ref indicator, sprite, sizeUnits, offset, childName);
        }

        private void RefreshIndicator(
            ref IndicatorState indicator,
            Sprite sprite,
            Vector2 sizeUnits,
            Vector3 offset,
            string childName)
        {
            var renderer = EnsureIndicatorRenderer(ref indicator, childName);
            if (renderer == null)
            {
                return;
            }

            renderer.enabled = indicator.IsVisible;
            renderer.sprite = sprite;
            renderer.color = Color.white;
            renderer.sortingOrder = indicatorSortingOrder;
            renderer.transform.position = indicator.WorldPosition + offset;
            renderer.transform.rotation = Quaternion.identity;
            renderer.transform.localScale = ComputeSpriteScale(sprite, sizeUnits);
        }

        private SpriteRenderer EnsureIndicatorRenderer(ref IndicatorState indicator, string childName)
        {
            if (indicator.Renderer != null)
            {
                return indicator.Renderer;
            }

            var child = new GameObject(childName);
            child.layer = gameObject.layer;
            child.transform.SetParent(transform, false);

            var renderer = child.AddComponent<SpriteRenderer>();
            renderer.enabled = false;
            renderer.sortingOrder = indicatorSortingOrder;
            indicator.Renderer = renderer;
            return renderer;
        }

        private static Vector3 ComputeSpriteScale(Sprite sprite, Vector2 sizeUnits)
        {
            if (sprite == null)
            {
                return Vector3.one;
            }

            var spriteSize = sprite.bounds.size;
            var width = spriteSize.x > 0f ? sizeUnits.x / spriteSize.x : 1f;
            var height = spriteSize.y > 0f ? sizeUnits.y / spriteSize.y : 1f;
            return new Vector3(width, height, 1f);
        }

        private static void HideIndicator(ref IndicatorState indicator)
        {
            indicator.IsVisible = false;
            indicator.HideAtTime = 0f;

            if (indicator.Renderer != null)
            {
                indicator.Renderer.enabled = false;
            }
        }

        private struct ActiveJump
        {
            public CharacterJumpSpec Spec;
            public float StartTime;
        }

        private struct PulseState
        {
            public bool IsActive;
            public float ElapsedSeconds;
            public int QueuedCount;
        }

        private struct IndicatorState
        {
            public SpriteRenderer Renderer;
            public bool IsVisible;
            public float HideAtTime;
            public Vector3 WorldPosition;
        }
    }
}

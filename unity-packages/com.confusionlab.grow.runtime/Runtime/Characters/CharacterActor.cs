using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterActor : MonoBehaviour, IPointerClickHandler
    {
        public static CharacterActor Instance { get; private set; }

        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private Renderer[] tintRenderers;
        [SerializeField] private TextMesh labelText;
        [SerializeField] private AudioSource talkAudioSource;
        [SerializeField] private AudioClip[] talkAudioClips = Array.Empty<AudioClip>();
        [SerializeField] private float talkAudioVolume = 1f;
        [SerializeField] private Vector2 talkAudioPitchRange = new Vector2(0.96f, 1.04f);

        private int lastTalkAudioClipIndex = -1;

        private void OnEnable()
        {
            if (Instance != null && Instance != this)
            {
                Debug.LogWarning("Multiple CharacterActor instances detected. Using the latest one.");
            }

            Instance = this;
            InputSystemSupport.EnsurePointerInputReady();
            InputSystemSupport.WarnIfMissingRaycastCollider(this);
            AttachSnapshotStore();
            ApplyCurrentChildProfile();
        }

        private void Start()
        {
            AttachSnapshotStore();
            ApplyCurrentChildProfile();
        }

        private void OnDisable()
        {
            if (Instance == this)
            {
                Instance = null;
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }
        }

        public void ApplyCurrentChildProfile()
        {
            if (snapshotStore?.Child == null)
            {
                return;
            }

            var child = snapshotStore.Child;
            gameObject.name = "Character_" + child.Name;

            if (labelText != null)
            {
                labelText.text = string.IsNullOrWhiteSpace(child.CharacterDisplayName)
                    ? child.Name
                    : child.Name + "\n" + child.CharacterDisplayName;
            }

            if (!ColorUtility.TryParseHtmlString(child.ColorHex, out var tint))
            {
                tint = new Color(0.98f, 0.73f, 0.42f, 1f);
            }

            for (var index = 0; index < tintRenderers.Length; index += 1)
            {
                var renderer = tintRenderers[index];
                if (renderer is SpriteRenderer spriteRenderer)
                {
                    spriteRenderer.color = tint;
                    continue;
                }

                if (renderer != null && renderer.material != null)
                {
                    renderer.material.color = tint;
                }
            }
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            CharacterMover2D.Instance?.TriggerTapPulse();
            NarrativeRuntime.RunMainCharacterOccasion("character_tap");
        }

        public void PlayRandomTalkSound()
        {
            var audioSource = ResolveTalkAudioSource();
            var clip = ChooseRandomTalkClip();
            if (audioSource == null || clip == null)
            {
                return;
            }

            audioSource.pitch = UnityEngine.Random.Range(
                Mathf.Min(talkAudioPitchRange.x, talkAudioPitchRange.y),
                Mathf.Max(talkAudioPitchRange.x, talkAudioPitchRange.y));
            audioSource.PlayOneShot(clip, Mathf.Clamp01(talkAudioVolume));
        }

        private void AttachSnapshotStore()
        {
            var nextStore = snapshotStore != null
                ? snapshotStore
                : SnapshotStore.Instance != null
                    ? SnapshotStore.Instance
                    : FindFirstObjectByType<SnapshotStore>();

            if (nextStore == null)
            {
                return;
            }

            if (snapshotStore != null)
            {
                snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            }

            snapshotStore = nextStore;
            snapshotStore.SnapshotChanged -= HandleSnapshotChanged;
            snapshotStore.SnapshotChanged += HandleSnapshotChanged;
        }

        private void HandleSnapshotChanged(ChildBootstrapEnvelope bootstrap)
        {
            ApplyCurrentChildProfile();
        }

        private AudioSource ResolveTalkAudioSource()
        {
            if (talkAudioSource != null)
            {
                return talkAudioSource;
            }

            talkAudioSource = GetComponent<AudioSource>();
            if (talkAudioSource == null)
            {
                talkAudioSource = gameObject.AddComponent<AudioSource>();
            }

            talkAudioSource.playOnAwake = false;
            talkAudioSource.loop = false;
            talkAudioSource.spatialBlend = 0f;
            return talkAudioSource;
        }

        private AudioClip ChooseRandomTalkClip()
        {
            if (talkAudioClips == null || talkAudioClips.Length == 0)
            {
                return null;
            }

            var validClipCount = 0;
            for (var index = 0; index < talkAudioClips.Length; index += 1)
            {
                if (talkAudioClips[index] != null)
                {
                    validClipCount += 1;
                }
            }

            if (validClipCount == 0)
            {
                return null;
            }

            var clipIndex = lastTalkAudioClipIndex;
            for (var attempt = 0; attempt < 8; attempt += 1)
            {
                var candidateIndex = UnityEngine.Random.Range(0, talkAudioClips.Length);
                var candidateClip = talkAudioClips[candidateIndex];
                if (candidateClip == null)
                {
                    continue;
                }

                if (validClipCount > 1 && candidateIndex == lastTalkAudioClipIndex)
                {
                    continue;
                }

                clipIndex = candidateIndex;
                break;
            }

            if (clipIndex < 0 || clipIndex >= talkAudioClips.Length || talkAudioClips[clipIndex] == null)
            {
                for (var index = 0; index < talkAudioClips.Length; index += 1)
                {
                    if (talkAudioClips[index] == null)
                    {
                        continue;
                    }

                    clipIndex = index;
                    break;
                }
            }

            if (clipIndex < 0 || clipIndex >= talkAudioClips.Length)
            {
                return null;
            }

            lastTalkAudioClipIndex = clipIndex;
            return talkAudioClips[clipIndex];
        }
    }
}

using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    public sealed class CharacterActor : MonoBehaviour, IPointerClickHandler
    {
        [SerializeField] private SnapshotStore snapshotStore;
        [SerializeField] private Renderer[] tintRenderers;
        [SerializeField] private TextMesh labelText;

        private void OnEnable()
        {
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
    }
}

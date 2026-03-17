using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;

namespace ConfusionLab.Grow.Runtime
{
    internal static class InputSystemSupport
    {
        public static void EnsurePointerInputReady(Camera worldCamera = null)
        {
            if (!Application.isPlaying)
            {
                return;
            }

            EnsureEventSystem();
            EnsureWorldRaycasters(worldCamera);
        }

        public static void EnsureEventSystem()
        {
            if (!Application.isPlaying)
            {
                return;
            }

            var eventSystem = EventSystem.current;
            if (eventSystem == null)
            {
                var eventSystemObject = new GameObject("EventSystem", typeof(EventSystem), typeof(InputSystemUIInputModule));
                Object.DontDestroyOnLoad(eventSystemObject);
                eventSystem = eventSystemObject.GetComponent<EventSystem>();
            }

            if (eventSystem.GetComponent<InputSystemUIInputModule>() == null)
            {
                eventSystem.gameObject.AddComponent<InputSystemUIInputModule>();
            }

            DestroyIfPresent(eventSystem.GetComponent<StandaloneInputModule>());
            DestroyIfPresent(eventSystem.gameObject.GetComponent("TouchInputModule"));
        }

        public static void EnsureWorldRaycasters(Camera worldCamera = null)
        {
            if (!Application.isPlaying)
            {
                return;
            }

            var resolvedCamera = worldCamera != null
                ? worldCamera
                : Camera.main != null
                    ? Camera.main
                    : Object.FindFirstObjectByType<Camera>();

            if (resolvedCamera == null)
            {
                return;
            }

            if (resolvedCamera.GetComponent<PhysicsRaycaster>() == null)
            {
                resolvedCamera.gameObject.AddComponent<PhysicsRaycaster>();
            }

            if (resolvedCamera.GetComponent<Physics2DRaycaster>() == null)
            {
                resolvedCamera.gameObject.AddComponent<Physics2DRaycaster>();
            }
        }

        public static void WarnIfMissingRaycastCollider(Component component)
        {
            if (component == null)
            {
                return;
            }

            var gameObject = component.gameObject;
            if (gameObject.GetComponent<Collider>() != null ||
                gameObject.GetComponent<Collider2D>() != null ||
                gameObject.GetComponentInChildren<Collider>(true) != null ||
                gameObject.GetComponentInChildren<Collider2D>(true) != null)
            {
                return;
            }

            Debug.LogWarning(
                component.GetType().Name +
                " expects a Collider or Collider2D on " +
                gameObject.name +
                " so pointer events can reach it.",
                component
            );
        }

        private static void DestroyIfPresent(Component component)
        {
            if (component == null)
            {
                return;
            }

            if (component is Behaviour behaviour)
            {
                behaviour.enabled = false;
            }

            if (Application.isPlaying)
            {
                Object.Destroy(component);
                return;
            }

            Object.DestroyImmediate(component);
        }
    }
}

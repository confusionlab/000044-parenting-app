using UnityEngine;
using UnityEngine.InputSystem;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Rigidbody2D))]
    public sealed class BirdFlightPlayer : MonoBehaviour
    {
        [SerializeField] private BirdFlightGameController gameController;
        [SerializeField] private Rigidbody2D body;
        [SerializeField] private float forwardSpeed = 4.5f;
        [SerializeField] private float flapVelocity = 5.5f;
        [SerializeField] private float maxRiseVelocity = 6f;
        [SerializeField] private float maxFallVelocity = 7f;
        [SerializeField] private float upwardTiltAngle = 28f;
        [SerializeField] private float downwardTiltAngle = -65f;
        [SerializeField] private float tiltSmoothing = 8f;

        private bool isRunning;

        private void Awake()
        {
            body ??= GetComponent<Rigidbody2D>();
        }

        private void Update()
        {
            if (!isRunning)
            {
                return;
            }

            if (WasPrimaryPressedThisFrame())
            {
                var nextVelocity = body.linearVelocity;
                nextVelocity.y = flapVelocity;
                body.linearVelocity = nextVelocity;
            }

            var targetAngle = Mathf.Lerp(downwardTiltAngle, upwardTiltAngle, Mathf.InverseLerp(-maxFallVelocity, maxRiseVelocity, body.linearVelocity.y));
            transform.rotation = Quaternion.Lerp(
                transform.rotation,
                Quaternion.Euler(0f, 0f, targetAngle),
                Time.deltaTime * tiltSmoothing
            );
        }

        private void FixedUpdate()
        {
            if (!isRunning)
            {
                return;
            }

            var nextVelocity = body.linearVelocity;
            nextVelocity.x = forwardSpeed;
            nextVelocity.y = Mathf.Clamp(nextVelocity.y, -maxFallVelocity, maxRiseVelocity);
            body.linearVelocity = nextVelocity;
        }

        private void OnCollisionEnter2D(Collision2D collision)
        {
            if (!isRunning)
            {
                return;
            }

            gameController?.HandleBirdCrash();
        }

        public void Bind(BirdFlightGameController nextGameController)
        {
            gameController = nextGameController;
        }

        public void ResetForLevel(Vector3 spawnPosition)
        {
            if (body == null)
            {
                body = GetComponent<Rigidbody2D>();
            }

            body.simulated = true;
            body.linearVelocity = Vector2.zero;
            body.angularVelocity = 0f;
            transform.position = spawnPosition;
            transform.rotation = Quaternion.identity;
            isRunning = true;
        }

        public void StopFlight()
        {
            isRunning = false;
            if (body == null)
            {
                return;
            }

            body.linearVelocity = Vector2.zero;
            body.angularVelocity = 0f;
        }

        public float CurrentY => transform.position.y;

        private static bool WasPrimaryPressedThisFrame()
        {
            return Mouse.current != null && Mouse.current.leftButton.wasPressedThisFrame ||
                Touchscreen.current != null && Touchscreen.current.primaryTouch.press.wasPressedThisFrame;
        }
    }
}

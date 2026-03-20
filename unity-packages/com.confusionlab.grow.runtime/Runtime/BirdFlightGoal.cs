using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Collider2D))]
    public sealed class BirdFlightGoal : MonoBehaviour
    {
        private BirdFlightGameController gameController;

        public void Bind(BirdFlightGameController nextGameController)
        {
            gameController = nextGameController;
        }

        private void Reset()
        {
            var trigger = GetComponent<Collider2D>();
            if (trigger != null)
            {
                trigger.isTrigger = true;
            }
        }

        private void OnTriggerEnter2D(Collider2D other)
        {
            if (!isActiveAndEnabled)
            {
                return;
            }

            if (other.GetComponentInParent<BirdFlightPlayer>() == null)
            {
                return;
            }

            if (gameController == null)
            {
                gameController = FindFirstObjectByType<BirdFlightGameController>();
            }

            gameController?.HandleGoalReached(this);
        }
    }
}

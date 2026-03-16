using UnityEngine;
using UnityEngine.EventSystems;

namespace ConfusionLab.Grow.Runtime
{
    internal static class UiInputGuard
    {
        public static bool IsPointerOverUi()
        {
            if (EventSystem.current == null)
            {
                return false;
            }

            if (Input.touchCount > 0)
            {
                for (var index = 0; index < Input.touchCount; index += 1)
                {
                    if (EventSystem.current.IsPointerOverGameObject(Input.GetTouch(index).fingerId))
                    {
                        return true;
                    }
                }
            }

            return EventSystem.current.IsPointerOverGameObject();
        }
    }
}

using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    [CreateAssetMenu(fileName = "UiFontConfig", menuName = "ConfusionLab/UI Font Config")]
    public sealed class UiFontConfig : ScriptableObject
    {
        [SerializeField] private Font regularFont;
        [SerializeField] private Font boldFont;

        public Font RegularFont => regularFont;
        public Font BoldFont => boldFont;
    }
}

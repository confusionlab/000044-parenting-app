using UnityEngine;

namespace ConfusionLab.Grow.Runtime
{
    public static class UiFontProvider
    {
        private static readonly string[] PreferredRoundedFontNames =
        {
            "SF Compact Rounded",
            ".SF Compact Rounded",
            "SFCompactRounded-Regular",
            "SFCompactRounded-Medium",
            "SFCompactRounded-Bold",
        };

        private static Font roundedUiFont;
        private static bool hasTriedLoadRoundedUiFont;

        public static Font GetRoundedUiFont()
        {
            if (roundedUiFont != null)
            {
                return roundedUiFont;
            }

            if (!hasTriedLoadRoundedUiFont)
            {
                hasTriedLoadRoundedUiFont = true;
                roundedUiFont = Font.CreateDynamicFontFromOSFont(PreferredRoundedFontNames, 32);
            }

            if (roundedUiFont != null)
            {
                return roundedUiFont;
            }

            var builtin = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            return builtin != null ? builtin : Resources.GetBuiltinResource<Font>("Arial.ttf");
        }
    }
}

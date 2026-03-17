using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
#endif

namespace ConfusionLab.Grow.Runtime
{
    public static class UiFontProvider
    {
        private const string FontConfigResourcesPath = "UI/UiFontConfig";
        private const string FontConfigAssetPath = "Assets/Resources/UI/UiFontConfig.asset";
        private const string RegularFontAssetPath = "Assets/UI/Fonts/Nunito-Regular.ttf";
        private const string BoldFontAssetPath = "Assets/UI/Fonts/Nunito-Bold.ttf";
        private static readonly string[] PreferredRoundedFontNames =
        {
            "SF Compact Rounded",
            ".SF Compact Rounded",
            "SFCompactRounded-Regular",
            "SFCompactRounded-Medium",
            "SFCompactRounded-Bold",
        };

        private static UiFontConfig cachedConfig;
        private static Font regularUiFont;
        private static Font boldUiFont;
        private static bool hasTriedLoadProjectFonts;
        private static Font fallbackRoundedUiFont;
        private static bool hasTriedLoadFallbackRoundedUiFont;

        public static Font GetRoundedUiFont()
        {
            return GetRegularUiFont();
        }

        public static void ResetCache()
        {
            cachedConfig = null;
            regularUiFont = null;
            boldUiFont = null;
            hasTriedLoadProjectFonts = false;
            fallbackRoundedUiFont = null;
            hasTriedLoadFallbackRoundedUiFont = false;
        }

        public static Font GetRegularUiFont()
        {
            EnsureProjectFontsLoaded();
            if (regularUiFont != null)
            {
                return regularUiFont;
            }

            return GetFallbackRoundedUiFont();
        }

        public static Font GetBoldUiFont()
        {
            EnsureProjectFontsLoaded();
            if (boldUiFont != null)
            {
                return boldUiFont;
            }

            return GetRegularUiFont();
        }

        public static Font GetUiFont(FontStyle style)
        {
            return style == FontStyle.Bold || style == FontStyle.BoldAndItalic
                ? GetBoldUiFont()
                : GetRegularUiFont();
        }

        public static void ApplyFont(TextMesh textMesh, FontStyle style)
        {
            if (textMesh == null)
            {
                return;
            }

            var font = GetUiFont(style);
            if (font != null)
            {
                textMesh.font = font;
                textMesh.fontStyle = UsesDedicatedFontForStyle(style) ? FontStyle.Normal : style;
            }
        }

        public static void ApplyFont(UnityEngine.UI.Text text, FontStyle style)
        {
            if (text == null)
            {
                return;
            }

            var font = GetUiFont(style);
            if (font != null)
            {
                text.font = font;
                text.fontStyle = UsesDedicatedFontForStyle(style) ? FontStyle.Normal : style;
            }
        }

        private static bool UsesDedicatedFontForStyle(FontStyle style)
        {
            return (style == FontStyle.Bold || style == FontStyle.BoldAndItalic) &&
                   GetBoldUiFont() != null &&
                   GetBoldUiFont() != GetRegularUiFont();
        }

        private static void EnsureProjectFontsLoaded()
        {
            if (regularUiFont != null && boldUiFont != null)
            {
                return;
            }

            hasTriedLoadProjectFonts = true;
            cachedConfig = Resources.Load<UiFontConfig>(FontConfigResourcesPath);
#if UNITY_EDITOR
            if (cachedConfig == null)
            {
                cachedConfig = AssetDatabase.LoadAssetAtPath<UiFontConfig>(FontConfigAssetPath);
            }
#endif
            if (cachedConfig != null)
            {
                if (regularUiFont == null)
                {
                    regularUiFont = cachedConfig.RegularFont;
                }

                if (boldUiFont == null)
                {
                    boldUiFont = cachedConfig.BoldFont;
                }
            }

#if UNITY_EDITOR
            if (regularUiFont == null)
            {
                regularUiFont = AssetDatabase.LoadAssetAtPath<Font>(RegularFontAssetPath);
            }

            if (boldUiFont == null)
            {
                boldUiFont = AssetDatabase.LoadAssetAtPath<Font>(BoldFontAssetPath);
            }
#endif

            if (boldUiFont == null)
            {
                boldUiFont = regularUiFont;
            }

            if (regularUiFont == null && boldUiFont != null)
            {
                regularUiFont = boldUiFont;
            }
        }

        private static Font GetFallbackRoundedUiFont()
        {
            if (fallbackRoundedUiFont != null)
            {
                return fallbackRoundedUiFont;
            }

            if (!hasTriedLoadFallbackRoundedUiFont)
            {
                hasTriedLoadFallbackRoundedUiFont = true;
                fallbackRoundedUiFont = Font.CreateDynamicFontFromOSFont(PreferredRoundedFontNames, 32);
            }

            if (fallbackRoundedUiFont != null)
            {
                return fallbackRoundedUiFont;
            }

            var builtin = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            return builtin != null ? builtin : Resources.GetBuiltinResource<Font>("Arial.ttf");
        }
    }
}

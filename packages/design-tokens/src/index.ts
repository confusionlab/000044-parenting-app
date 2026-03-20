export const colors = {
  ink: "#203042",
  inkSoft: "#5D7186",
  paper: "#FFFDF8",
  paperStrong: "#FFFFFF",
  line: "#D9E1E8",
  sand: "#F7E9C6",
  sandLight: "#F6ECD8",
  sandDark: "#D9CFBA",
  grass: "#D6EFC7",
  sky: "#D8F0FF",
  sun: "#FFC857",
  peach: "#FFB38A",
  mint: "#9EE3D5",
  coral: "#F07B72",
  success: "#2E8B57",
  danger: "#C85555",
  shadow: "rgba(32, 48, 66, 0.12)",
} as const;

export const fonts = {
  base: "Nunito",
  native: {
    regular: "Nunito-Regular",
    extraBold: "Nunito-ExtraBold",
  },
} as const;

export function resolveNativeFontFamily(fontWeight?: string | number) {
  if (fontWeight === undefined || fontWeight === null) {
    return fonts.native.regular;
  }

  if (fontWeight === "bold") {
    return fonts.native.extraBold;
  }

  if (fontWeight === "normal") {
    return fonts.native.regular;
  }

  const parsedWeight =
    typeof fontWeight === "number"
      ? fontWeight
      : Number.parseInt(String(fontWeight), 10);

  if (!Number.isNaN(parsedWeight) && parsedWeight >= 700) {
    return fonts.native.extraBold;
  }

  return fonts.native.regular;
}

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

export const typography = {
  title: {
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  heading: {
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    fontWeight: "500",
    lineHeight: 22,
  },
  small: {
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
  },
} as const;

export const shadows = {
  card: {
    shadowColor: colors.shadow,
    shadowOpacity: 1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 5,
  },
} as const;

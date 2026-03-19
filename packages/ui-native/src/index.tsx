import type { PropsWithChildren } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, radii, spacing, typography } from "@repo/design-tokens";

const sharedPaperTextureSource: ImageSourcePropType = require("./assets/paper.png");

export function Surface({
  children,
  tone = "paper",
}: PropsWithChildren<{ tone?: "paper" | "sky" | "sand" | "grass" }>) {
  const background = {
    paper: colors.paper,
    sky: colors.sky,
    sand: colors.sand,
    grass: colors.grass,
  }[tone];
  return <View style={[styles.surface, { backgroundColor: background }]}>{children}</View>;
}

export function AppButton({
  label,
  onPress,
  tone = "primary",
}: {
  label: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const palette = {
    primary: { backgroundColor: colors.ink, color: colors.paperStrong },
    secondary: { backgroundColor: colors.sun, color: colors.ink },
    ghost: { backgroundColor: colors.paperStrong, color: colors.ink },
    danger: { backgroundColor: colors.danger, color: colors.paperStrong },
  }[tone];
  return (
    <Pressable onPress={onPress} style={[styles.button, { backgroundColor: palette.backgroundColor }]}>
      <Text style={[styles.buttonLabel, { color: palette.color }]}>{label}</Text>
    </Pressable>
  );
}

export function PaperTabButton({
  active,
  children,
  disabled = false,
  onPress,
  stretch = false,
  style,
  textureOpacity = 0.12,
  textureSource = sharedPaperTextureSource,
}: PropsWithChildren<{
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  stretch?: boolean;
  style?: StyleProp<ViewStyle>;
  textureOpacity?: number;
  textureSource?: ImageSourcePropType;
}>) {
  const depth = active ? 8 : 4;
  const palette = active
    ? {
        face: colors.sun,
        edge: "#9C7422",
        border: "#CC9A1A",
      }
    : {
        face: colors.paperStrong,
        edge: "#C9B89D",
        border: colors.line,
      };

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[stretch ? styles.paperTabStretch : null, style, disabled ? styles.paperTabDisabled : null]}
    >
      {({ pressed }) => (
        <View style={[styles.paperTabRoot, { paddingBottom: depth }]}>
          <View
            pointerEvents="none"
            style={[styles.paperTabEdge, { backgroundColor: palette.edge, top: depth }]}
          />
          <View
            style={[
              styles.paperTabFace,
              {
                backgroundColor: palette.face,
                borderColor: palette.border,
                transform: [{ translateY: pressed ? depth : 0 }],
              },
            ]}
          >
            {textureSource ? (
              <Image
                resizeMode="cover"
                source={textureSource}
                style={[styles.paperTexture, { opacity: textureOpacity }]}
              />
            ) : null}
            <View style={styles.paperTabContent}>{children}</View>
          </View>
        </View>
      )}
    </Pressable>
  );
}

export function SectionHeading({
  title,
  caption,
}: {
  title: string;
  caption?: string;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.heading}>{title}</Text>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

export function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.md,
  },
  button: {
    borderRadius: radii.pill,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  buttonLabel: {
    fontWeight: "700",
    fontSize: typography.body.fontSize,
  },
  paperTabStretch: {
    flex: 1,
  },
  paperTabDisabled: {
    opacity: 0.68,
  },
  paperTabRoot: {
    position: "relative",
  },
  paperTabEdge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.pill,
  },
  paperTabFace: {
    minHeight: 48,
    borderRadius: radii.pill,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  paperTexture: {
    ...StyleSheet.absoluteFillObject,
  },
  paperTabContent: {
    minHeight: 24,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.xs,
  },
  heading: {
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
    color: colors.ink,
  },
  caption: {
    fontSize: typography.small.fontSize,
    color: colors.inkSoft,
  },
  pill: {
    alignSelf: "flex-start",
    borderRadius: radii.pill,
    backgroundColor: colors.sky,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pillText: {
    color: colors.ink,
    fontWeight: "700",
    fontSize: typography.small.fontSize,
  },
});

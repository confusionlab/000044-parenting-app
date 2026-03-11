import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radii, spacing, typography } from "@repo/design-tokens";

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

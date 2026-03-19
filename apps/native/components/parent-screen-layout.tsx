"use client";

import { type PropsWithChildren, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, spacing, typography } from "@repo/design-tokens";
import { AppText as Text } from "@repo/ui-native";

export const parentScreenHorizontalPadding = spacing.lg;

export function ParentScreenInset({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[styles.inset, style]}>{children}</View>;
}

export function ParentScreenHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <ParentScreenInset>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
    </ParentScreenInset>
  );
}

const styles = StyleSheet.create({
  inset: {
    paddingHorizontal: parentScreenHorizontalPadding,
  },
  header: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  headerText: {
    flex: 1,
    gap: 4,
  },
  title: {
    color: colors.ink,
    fontSize: 42,
    fontWeight: "800",
    letterSpacing: -1.2,
  },
  subtitle: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
    fontWeight: "500",
  },
});

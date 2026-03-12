"use client";

import { type PropsWithChildren } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { spacing } from "@repo/design-tokens";

export const parentScreenHorizontalPadding = spacing.lg;

export function ParentScreenInset({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[styles.inset, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  inset: {
    paddingHorizontal: parentScreenHorizontalPadding,
  },
});

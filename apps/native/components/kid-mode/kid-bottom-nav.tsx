import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, spacing } from "@repo/design-tokens";

export type KidPanel = "actions" | "points" | "quests" | "tickets";

const kidPanelLabels: Record<KidPanel, string> = {
  actions: "Actions",
  points: "Points",
  quests: "Quests",
  tickets: "Tickets",
};
const kidPanelButtonColors: Record<KidPanel, string> = {
  actions: "#ff9fc8",
  points: "#8dd8ff",
  quests: "#86e06c",
  tickets: "#c5adff",
};
const kidPanelButtonColorsDimmed: Record<KidPanel, string> = {
  actions: "#ead5e0",
  points: "#d3e8f3",
  quests: "#d9e8cd",
  tickets: "#e2ddf3",
};

export function KidBottomNav({
  value,
  onChange,
  backgroundColor = "#fff7e8",
}: {
  value: KidPanel;
  onChange: (value: KidPanel) => void;
  backgroundColor?: string;
}) {
  return (
    <View style={[styles.kidBottomNav, { backgroundColor }]}>
      {(["actions", "points", "quests", "tickets"] as const).map((item) => {
        const active = item === value;
        return (
          <Pressable
            key={item}
            onPress={() => onChange(item)}
            style={[
              styles.kidBottomNavButton,
              {
                backgroundColor: active
                  ? kidPanelButtonColors[item]
                  : kidPanelButtonColorsDimmed[value],
              },
            ]}
          >
            <Text
              style={[
                styles.kidBottomNavLabel,
                active ? styles.kidBottomNavLabelActive : null,
              ]}
            >
              {kidPanelLabels[item]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  kidBottomNav: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    backgroundColor: "#fff7e8",
  },
  kidBottomNavButton: {
    flex: 1,
    minHeight: 98,
    borderRadius: 999,
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  kidBottomNavLabel: {
    color: colors.inkSoft,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.2,
    textAlign: "center",
  },
  kidBottomNavLabelActive: {
    color: "#18314a",
  },
});

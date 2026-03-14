import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radii, shadows, spacing } from "@repo/design-tokens";

export type KidPanel = "actions" | "points" | "quests" | "tickets";

const kidPanelLabels: Record<KidPanel, string> = {
  actions: "Actions",
  points: "Points",
  quests: "Quests",
  tickets: "Tickets",
};

export function KidBottomNav({
  value,
  onChange,
}: {
  value: KidPanel;
  onChange: (value: KidPanel) => void;
}) {
  return (
    <View style={styles.kidBottomNav}>
      {(["actions", "points", "quests", "tickets"] as const).map((item) => {
        const active = item === value;
        return (
          <Pressable
            key={item}
            onPress={() => onChange(item)}
            style={[styles.kidBottomNavButton, active ? styles.kidBottomNavButtonActive : null]}
          >
            <Text style={[styles.kidBottomNavLabel, active ? styles.kidBottomNavLabelActive : null]}>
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
    borderTopWidth: 1,
    borderTopColor: "#eadfc9",
    backgroundColor: "#fff7e8",
  },
  kidBottomNavButton: {
    flex: 1,
    minHeight: 84,
    borderRadius: 24,
    backgroundColor: "#f2e6cf",
    borderWidth: 1,
    borderColor: "#dfcfb3",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    ...shadows.card,
  },
  kidBottomNavButtonActive: {
    backgroundColor: "#ffe27a",
    borderColor: "#18314a",
  },
  kidBottomNavLabel: {
    color: colors.inkSoft,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  kidBottomNavLabelActive: {
    color: "#18314a",
  },
});

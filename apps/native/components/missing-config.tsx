import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";

import { colors, spacing, typography } from "@repo/design-tokens";
import { Pill, SectionHeading, Surface } from "@repo/ui-native";

export function MissingConfigScreen({
  hasClerk,
  hasConvex,
  signInStrategy,
}: {
  hasClerk: boolean;
  hasConvex: boolean;
  signInStrategy: string | null;
}) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Surface tone="sand">
          <SectionHeading
            title="Native app"
            caption="Add the real Expo env vars before using the live parent and kid flows."
          />
          <View style={styles.badgeRow}>
            <Pill text={hasClerk ? "Clerk ready" : "Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY"} />
            <Pill text={hasConvex ? "Convex ready" : "Missing EXPO_PUBLIC_CONVEX_URL"} />
            <Pill text={signInStrategy ? `SSO: ${signInStrategy}` : "Missing EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY"} />
          </View>
          <Text style={styles.copy}>
            The app shell, parent dashboard, kid mode, PIN exit, and live mutations are wired. Runtime auth stays blocked
            until the real Expo keys are present.
          </Text>
        </Surface>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f4efe4",
  },
  content: {
    flexGrow: 1,
    padding: spacing.lg,
    justifyContent: "center",
  },
  badgeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  copy: {
    marginTop: spacing.sm,
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
    lineHeight: 22,
  },
});

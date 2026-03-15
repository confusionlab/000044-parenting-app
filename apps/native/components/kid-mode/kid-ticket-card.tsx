import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { radii, spacing } from "@repo/design-tokens";

const TICKET_COLORS = [
  { bg: "#F97316", frame: "#EA580C", text: "#FFF7ED" },
  { bg: "#8B5CF6", frame: "#7C3AED", text: "#F5F3FF" },
  { bg: "#3B82F6", frame: "#2563EB", text: "#EFF6FF" },
  { bg: "#EC4899", frame: "#DB2777", text: "#FDF2F8" },
  { bg: "#22C55E", frame: "#16A34A", text: "#F0FDF4" },
  { bg: "#14B8A6", frame: "#0D9488", text: "#F0FDFA" },
];

type KidTicketCardProps = {
  name: string;
  cost: string;
  canRequest: boolean;
  affordable: boolean;
  colorIndex: number;
  ticketNumber: number;
  onPress: () => void;
};

export function KidTicketCard({
  name,
  cost,
  canRequest,
  affordable,
  colorIndex,
  ticketNumber,
  onPress,
}: KidTicketCardProps) {
  const tc = TICKET_COLORS[colorIndex % TICKET_COLORS.length]!;
  const ticketNum = String(ticketNumber).padStart(3, "0");

  const buttonLabel = canRequest ? "Ask Parent!" : affordable ? "Wait" : "Locked";

  return (
    <View
      style={[
        styles.ticket,
        {
          backgroundColor: tc.bg,
          borderColor: tc.frame,
          opacity: canRequest ? 1 : 0.6,
        },
      ]}
    >
      {/* Header row: ticket number + icon */}
      <View style={styles.ticketTop}>
        <Text style={[styles.ticketNumber, { color: tc.text }]}>No. {ticketNum}</Text>
        <Text style={styles.ticketIcon}>🎟️</Text>
      </View>

      {/* Main title */}
      <Text style={styles.ticketName}>{name}</Text>

      {/* Cost */}
      <Text style={[styles.ticketCost, { color: tc.text }]}>{cost}</Text>

      {/* Stub divider with notch circles */}
      <View style={styles.dividerRow}>
        <View style={[styles.notch, styles.notchLeft]} />
        <View style={styles.dashedLine}>
          {Array.from({ length: 18 }).map((_, i) => (
            <View key={i} style={[styles.dash, { backgroundColor: tc.text }]} />
          ))}
        </View>
        <View style={[styles.notch, styles.notchRight]} />
      </View>

      {/* Bottom stub: CTA button */}
      <View style={styles.stub}>
        <Pressable
          accessibilityRole="button"
          disabled={!canRequest}
          onPress={onPress}
          style={[
            styles.button,
            {
              backgroundColor: canRequest ? "#FFFFFF" : "rgba(255,255,255,0.25)",
            },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: canRequest ? tc.bg : tc.text }]}>
            {buttonLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: {
    borderRadius: 16,
    borderWidth: 3,
    overflow: "hidden",
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: 0,
    gap: 4,
  },
  ticketTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  ticketNumber: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1,
    opacity: 0.85,
  },
  ticketIcon: {
    fontSize: 18,
  },
  ticketName: {
    fontSize: 32,
    fontWeight: "900",
    lineHeight: 36,
    letterSpacing: -0.5,
    color: "#FFFFFF",
    marginTop: 4,
  },
  ticketCost: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: -spacing.lg,
  },
  notch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#18314a",
  },
  notchLeft: {
    marginLeft: -10,
  },
  notchRight: {
    marginRight: -10,
  },
  dashedLine: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  dash: {
    width: 6,
    height: 2,
    borderRadius: 1,
    opacity: 0.5,
  },
  stub: {
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  button: {
    paddingHorizontal: spacing.xl,
    paddingVertical: 14,
    borderRadius: radii.pill,
    minWidth: 160,
    alignItems: "center",
  },
  buttonLabel: {
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
});

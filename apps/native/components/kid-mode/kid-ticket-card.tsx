import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Mask, Rect } from "react-native-svg";
import { radii, spacing } from "@repo/design-tokens";

const TICKET_WIDTH = 480;
const CORNER_R = 36; // concave corner cutout radius
const PUNCH_R = 9;   // punch hole radius on left/right edges
const NUM_PUNCHES = 7;

const TICKET_COLORS = [
  { bg: "#F97316", text: "#FFF7ED" },
  { bg: "#8B5CF6", text: "#F5F3FF" },
  { bg: "#3B82F6", text: "#EFF6FF" },
  { bg: "#EC4899", text: "#FDF2F8" },
  { bg: "#22C55E", text: "#F0FDF4" },
  { bg: "#14B8A6", text: "#F0FDFA" },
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
  const [ticketHeight, setTicketHeight] = useState(0);

  const tc = TICKET_COLORS[colorIndex % TICKET_COLORS.length]!;
  const ticketNum = String(ticketNumber).padStart(3, "0");
  const buttonLabel = canRequest ? "Ask Parent!" : affordable ? "Wait" : "Locked";

  // Edge-to-edge gap between consecutive circles (fixed)
  const circleGap = 10;
  // Center-to-center stride
  const stride = 2 * PUNCH_R + circleGap;

  // Find the largest count where the outer gap (space left over, split equally)
  // is >= circleGap. If not, drop one circle and retry.
  const computePunches = (h: number): number[] => {
    const available = h - 2 * CORNER_R;
    let n = NUM_PUNCHES;
    while (n > 1) {
      const groupHeight = n * 2 * PUNCH_R + (n - 1) * circleGap;
      const outerGap = (available - groupHeight) / 2;
      if (outerGap >= circleGap) break;
      n--;
    }
    const groupHeight = n * 2 * PUNCH_R + (n - 1) * circleGap;
    const outerGap = (available - groupHeight) / 2;
    const firstCenter = CORNER_R + outerGap + PUNCH_R;
    return Array.from({ length: n }, (_, i) => firstCenter + i * stride);
  };

  const punches = ticketHeight > 0 ? computePunches(ticketHeight) : [];

  return (
    <View
      style={[styles.ticket, { opacity: canRequest ? 1 : 0.65 }]}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) setTicketHeight(h);
      }}
    >
      {/* SVG mask: white rect = visible, black circles = transparent cutouts */}
      {ticketHeight > 0 && (
        <Svg
          style={StyleSheet.absoluteFill}
          width={TICKET_WIDTH}
          height={ticketHeight}
        >
          <Defs>
            <Mask id={`ticket-mask-${colorIndex}-${ticketNumber}`}>
              {/* Show everything by default */}
              <Rect x={0} y={0} width={TICKET_WIDTH} height={ticketHeight} fill="white" />

              {/* Cut concave corners */}
              <Circle cx={0} cy={0} r={CORNER_R} fill="black" />
              <Circle cx={TICKET_WIDTH} cy={0} r={CORNER_R} fill="black" />
              <Circle cx={0} cy={ticketHeight} r={CORNER_R} fill="black" />
              <Circle cx={TICKET_WIDTH} cy={ticketHeight} r={CORNER_R} fill="black" />

              {/* Cut punch holes on left and right edges */}
              {punches.map((y, i) => (
                <React.Fragment key={i}>
                  <Circle cx={0} cy={y} r={PUNCH_R} fill="black" />
                  <Circle cx={TICKET_WIDTH} cy={y} r={PUNCH_R} fill="black" />
                </React.Fragment>
              ))}
            </Mask>
          </Defs>

          {/* Ticket fill, clipped by mask */}
          <Rect
            x={0}
            y={0}
            width={TICKET_WIDTH}
            height={ticketHeight}
            fill={tc.bg}
            mask={`url(#ticket-mask-${colorIndex}-${ticketNumber})`}
          />
        </Svg>
      )}

      {/* Content */}
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <Text style={[styles.serial, { color: tc.text }]}>No. {ticketNum}</Text>
          <Text style={styles.emoji}>🎟️</Text>
        </View>

        <Text style={styles.name}>{name}</Text>
        <Text style={[styles.cost, { color: tc.text }]}>{cost}</Text>

        {/* Stub divider */}
        <View style={styles.dividerRow}>
          {Array.from({ length: 22 }).map((_, i) => (
            <View key={i} style={[styles.dividerDash, { backgroundColor: tc.text }]} />
          ))}
        </View>

        <View style={styles.stub}>
          <Pressable
            accessibilityRole="button"
            disabled={!canRequest}
            onPress={onPress}
            style={[
              styles.button,
              { backgroundColor: canRequest ? "#FFFFFF" : "rgba(255,255,255,0.25)" },
            ]}
          >
            <Text style={[styles.buttonLabel, { color: canRequest ? tc.bg : tc.text }]}>
              {buttonLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: {
    width: TICKET_WIDTH,
    alignSelf: "center",
  },
  content: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg + PUNCH_R,
    gap: 4,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  serial: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.5,
    opacity: 0.8,
  },
  emoji: {
    fontSize: 18,
  },
  name: {
    fontSize: 34,
    fontWeight: "900",
    lineHeight: 38,
    letterSpacing: -0.5,
    color: "#FFFFFF",
    marginTop: 4,
  },
  cost: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  dividerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  dividerDash: {
    width: 6,
    height: 2,
    borderRadius: 1,
    opacity: 0.45,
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

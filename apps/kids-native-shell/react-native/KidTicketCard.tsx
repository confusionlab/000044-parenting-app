import { Fragment, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Mask, Rect } from "react-native-svg";

import { colors, radii, shadows, spacing, typography } from "@repo/design-tokens";
import { AppText as Text } from "@repo/ui-native";

const CORNER_RADIUS = 26;
const PUNCH_RADIUS = 8;
const MAX_PUNCHES = 7;

const TICKET_COLORS = [
  { background: "#F97316", text: "#FFF7ED", accent: "#7C2D12" },
  { background: "#0EA5E9", text: "#F0F9FF", accent: "#0C4A6E" },
  { background: "#EC4899", text: "#FDF2F8", accent: "#831843" },
  { background: "#14B8A6", text: "#F0FDFA", accent: "#134E4A" },
  { background: "#8B5CF6", text: "#F5F3FF", accent: "#4C1D95" },
  { background: "#22C55E", text: "#F0FDF4", accent: "#14532D" },
] as const;

type KidTicketCardProps = {
  id: string;
  name: string;
  costLabel: string;
  canRequest: boolean;
  statusLabel: string;
  colorIndex: number;
  onPress: () => void;
};

export function KidTicketCard({
  id,
  name,
  costLabel,
  canRequest,
  statusLabel,
  colorIndex,
  onPress,
}: KidTicketCardProps) {
  const [ticketWidth, setTicketWidth] = useState(0);
  const [ticketHeight, setTicketHeight] = useState(0);

  const palette = TICKET_COLORS[colorIndex % TICKET_COLORS.length]!;
  const circleGap = 10;
  const stride = 2 * PUNCH_RADIUS + circleGap;
  const buttonLabel = canRequest ? "Request" : "Unavailable";

  const maskId = `ticket-mask-${id}`;
  const punches = ticketHeight > 0 ? computePunchCenters(ticketHeight, circleGap, stride) : [];

  return (
    <View
      style={[styles.ticketFrame, !canRequest ? styles.ticketFrameMuted : null]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && width !== ticketWidth) {
          setTicketWidth(width);
        }
        if (height > 0 && height !== ticketHeight) {
          setTicketHeight(height);
        }
      }}
    >
      {ticketWidth > 0 && ticketHeight > 0 ? (
        <Svg style={StyleSheet.absoluteFill} width={ticketWidth} height={ticketHeight}>
          <Defs>
            <Mask id={maskId}>
              <Rect x={0} y={0} width={ticketWidth} height={ticketHeight} fill="white" />
              <Circle cx={0} cy={0} r={CORNER_RADIUS} fill="black" />
              <Circle cx={ticketWidth} cy={0} r={CORNER_RADIUS} fill="black" />
              <Circle cx={0} cy={ticketHeight} r={CORNER_RADIUS} fill="black" />
              <Circle cx={ticketWidth} cy={ticketHeight} r={CORNER_RADIUS} fill="black" />
              {punches.map((y, index) => (
                <Fragment key={`punch-${index}`}>
                  <Circle cx={0} cy={y} r={PUNCH_RADIUS} fill="black" />
                  <Circle cx={ticketWidth} cy={y} r={PUNCH_RADIUS} fill="black" />
                </Fragment>
              ))}
            </Mask>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={ticketWidth}
            height={ticketHeight}
            fill={palette.background}
            mask={`url(#${maskId})`}
          />
        </Svg>
      ) : null}

      <View style={styles.ticketContent}>
        <View style={styles.ticketHeader}>
          <Text style={[styles.ticketEyebrow, { color: palette.text }]}>Reward ticket</Text>
          <View style={[styles.costBadge, { borderColor: palette.text }]}>
            <Text style={[styles.costBadgeText, { color: palette.text }]}>{costLabel}</Text>
          </View>
        </View>

        <Text style={styles.ticketName}>{name}</Text>
        <Text style={[styles.ticketStatus, { color: palette.text }]}>{statusLabel}</Text>

        <View style={styles.dividerRow}>
          {Array.from({ length: 20 }).map((_, index) => (
            <View
              key={`dash-${index}`}
              style={[styles.dividerDash, { backgroundColor: palette.text }]}
            />
          ))}
        </View>

        <View style={styles.stubRow}>
          <Text style={[styles.stubHint, { color: palette.text }]}>Ask a grown-up to approve it.</Text>
          <Pressable
            accessibilityRole="button"
            disabled={!canRequest}
            onPress={onPress}
            style={[
              styles.ticketButton,
              {
                backgroundColor: canRequest ? colors.paperStrong : "rgba(255,255,255,0.26)",
              },
            ]}
          >
            <Text style={[styles.ticketButtonLabel, { color: canRequest ? palette.accent : palette.text }]}>
              {buttonLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function computePunchCenters(height: number, circleGap: number, stride: number) {
  const available = height - 2 * CORNER_RADIUS;
  let count = MAX_PUNCHES;

  while (count > 1) {
    const groupHeight = count * 2 * PUNCH_RADIUS + (count - 1) * circleGap;
    const outerGap = (available - groupHeight) / 2;
    if (outerGap >= circleGap) {
      break;
    }
    count -= 1;
  }

  const groupHeight = count * 2 * PUNCH_RADIUS + (count - 1) * circleGap;
  const outerGap = (available - groupHeight) / 2;
  const firstCenter = CORNER_RADIUS + outerGap + PUNCH_RADIUS;
  return Array.from({ length: count }, (_, index) => firstCenter + index * stride);
}

const styles = StyleSheet.create({
  ticketFrame: {
    minHeight: 220,
    width: "100%",
    alignSelf: "stretch",
    overflow: "hidden",
    ...shadows.card,
  },
  ticketFrameMuted: {
    opacity: 0.76,
  },
  ticketContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  ticketHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  ticketEyebrow: {
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    opacity: 0.92,
  },
  costBadge: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  costBadgeText: {
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  ticketName: {
    color: colors.paperStrong,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: "900",
    letterSpacing: -0.6,
    marginTop: spacing.sm,
  },
  ticketStatus: {
    fontSize: typography.body.fontSize,
    lineHeight: 21,
    fontWeight: "700",
    maxWidth: "88%",
  },
  dividerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  dividerDash: {
    width: 7,
    height: 2,
    borderRadius: radii.pill,
    opacity: 0.45,
  },
  stubRow: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  stubHint: {
    fontSize: typography.small.fontSize,
    lineHeight: typography.small.lineHeight,
    fontWeight: "700",
    opacity: 0.9,
  },
  ticketButton: {
    minHeight: 48,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  ticketButtonLabel: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
});

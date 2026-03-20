import { Fragment, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  FeBlend,
  FeFlood,
  Filter,
  Image as SvgImage,
  Mask,
  Pattern,
  Rect,
} from "react-native-svg";

import { colors, shadows, spacing, typography } from "@repo/design-tokens";
import { AppButton, AppText as Text } from "@repo/ui-native";

const CORNER_RADIUS = 26;
const PUNCH_RADIUS = 8;
const MAX_PUNCHES = 7;
const textureSource = require("./assets/paper.png");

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
  pointTypeName: string;
  costPoints: number;
  currentPoints: number;
  availabilityLabel?: string | null;
  canRequest: boolean;
  colorIndex: number;
  onPress: () => void;
};

export function KidTicketCard({
  id,
  name,
  pointTypeName,
  costPoints,
  currentPoints,
  availabilityLabel = null,
  canRequest,
  colorIndex,
  onPress,
}: KidTicketCardProps) {
  const [ticketWidth, setTicketWidth] = useState(0);
  const [ticketHeight, setTicketHeight] = useState(0);

  const palette = TICKET_COLORS[colorIndex % TICKET_COLORS.length]!;
  const circleGap = 10;
  const stride = 2 * PUNCH_RADIUS + circleGap;
  const buttonLabel = canRequest ? "Request" : "Locked";
  const earnedPoints = Math.max(0, Math.min(currentPoints, costPoints));
  const pointsNeeded = Math.max(costPoints - currentPoints, 0);
  const progressRatio = costPoints > 0 ? earnedPoints / costPoints : 1;
  const progressPercent = `${Math.max(0, Math.min(100, progressRatio * 100))}%` as `${number}%`;

  const maskId = `ticket-mask-${id}`;
  const texturePatternId = `ticket-texture-${id}`;
  const textureMultiplyFilterId = `ticket-texture-multiply-${id}`;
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
            <Pattern
              id={texturePatternId}
              width={72}
              height={72}
              patternUnits="userSpaceOnUse"
            >
              <SvgImage
                href={textureSource}
                width={72}
                height={72}
                preserveAspectRatio="xMidYMid slice"
                filter={`url(#${textureMultiplyFilterId})`}
                opacity={1}
              />
            </Pattern>
            <Filter id={textureMultiplyFilterId}>
              <FeFlood floodColor={palette.background} result="ticketColor" />
              <FeBlend in="SourceGraphic" in2="ticketColor" mode="multiply" />
            </Filter>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={ticketWidth}
            height={ticketHeight}
            fill={palette.background}
            mask={`url(#${maskId})`}
          />
          <Rect
            x={0}
            y={0}
            width={ticketWidth}
            height={ticketHeight}
            fill={`url(#${texturePatternId})`}
            mask={`url(#${maskId})`}
          />
        </Svg>
      ) : null}

      <View style={styles.ticketContent}>
        <View style={styles.ticketTopRow}>
          <Text numberOfLines={2} style={styles.ticketName}>
            {name}
          </Text>
          <Text style={[styles.ticketCost, { color: palette.text }]}>
            {costPoints} {pointTypeName}
          </Text>
        </View>
        <View style={styles.ticketProgressBlock}>
          <View style={styles.ticketProgressTrack}>
            <View
              style={[
                styles.ticketProgressFill,
                {
                  width: progressPercent,
                  backgroundColor: palette.text,
                },
              ]}
            />
          </View>
          <Text style={[styles.ticketProgressLabel, { color: palette.text }]}>
            {pointsNeeded > 0
              ? `${pointsNeeded} more ${pointTypeName}`
              : `${costPoints} / ${costPoints} ${pointTypeName}`}
          </Text>
          {availabilityLabel ? (
            <Text style={[styles.ticketAvailabilityLabel, { color: palette.text }]}>
              {availabilityLabel}
            </Text>
          ) : null}
        </View>

        <View style={styles.ticketActionRow}>
          <AppButton
            label={buttonLabel}
            onPress={onPress}
            disabled={!canRequest}
            tone="ghost"
            size="sm"
            faceColor={canRequest ? colors.paperStrong : "rgba(255,255,255,0.22)"}
            textColor={canRequest ? palette.accent : palette.text}
            style={styles.ticketButton}
            labelStyle={styles.ticketButtonLabel}
          />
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
    width: "70%",
    minWidth: 248,
    maxWidth: 360,
    aspectRatio: 2,
    alignSelf: "center",
    overflow: "hidden",
    backgroundColor: "transparent",
    ...shadows.card,
  },
  ticketFrameMuted: {
    opacity: 0.76,
  },
  ticketContent: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  ticketTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  ticketName: {
    color: colors.paperStrong,
    flex: 1,
    fontSize: 26,
    lineHeight: 28,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  ticketCost: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
    textAlign: "right",
    maxWidth: "34%",
  },
  ticketProgressBlock: {
    marginTop: "auto",
    gap: spacing.xs,
  },
  ticketProgressTrack: {
    height: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.24)",
    overflow: "hidden",
  },
  ticketProgressFill: {
    height: "100%",
    borderRadius: 999,
  },
  ticketProgressLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
  },
  ticketAvailabilityLabel: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "700",
    opacity: 0.88,
  },
  ticketActionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: spacing.xs,
  },
  ticketButton: {
    alignSelf: "flex-end",
  },
  ticketButtonLabel: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
});

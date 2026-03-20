import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  ClipPath,
  Defs,
  FeBlend,
  FeFlood,
  Filter,
  G,
  Image as SvgImage,
  Path,
  Rect,
} from "react-native-svg";

import { colors, shadows, spacing, typography } from "@repo/design-tokens";
import { AppButton, AppText as Text } from "@repo/ui-native";

const CORNER_RADIUS = 26;
const PUNCH_RADIUS = 8;
const MAX_PUNCHES = 7;
const textureSource = require("./assets/paper.png");

const TICKET_COLORS = [
  { background: "#F7C9B6", text: "#6B3A2D", accent: "#7A4333" },
  { background: "#BFE2F5", text: "#234E68", accent: "#2B607C" },
  { background: "#F3C6DA", text: "#6E3652", accent: "#7C3F5D" },
  { background: "#BFE8DE", text: "#24584B", accent: "#2D6A5B" },
  { background: "#D8C9F3", text: "#4F3A78", accent: "#5D4590" },
  { background: "#CAEAC8", text: "#2F5A35", accent: "#3C6D42" },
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

  const clipPathId = `ticket-clip-${id}`;
  const textureMultiplyFilterId = `ticket-texture-multiply-${id}`;
  const punches = ticketHeight > 0 ? computePunchCenters(ticketHeight, circleGap, stride) : [];
  const ticketShapePath =
    ticketWidth > 0 && ticketHeight > 0
      ? buildTicketShapePath(ticketWidth, ticketHeight, punches)
      : "";
  const textureTileSize = 72;
  const textureColumns = Math.ceil(ticketWidth / textureTileSize) + 1;
  const textureRows = Math.ceil(ticketHeight / textureTileSize) + 1;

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
            <ClipPath id={clipPathId}>
              <Path d={ticketShapePath} fillRule="evenodd" />
            </ClipPath>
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
            clipPath={`url(#${clipPathId})`}
          />
          <G
            clipPath={`url(#${clipPathId})`}
            filter={`url(#${textureMultiplyFilterId})`}
          >
            {Array.from({ length: textureRows }, (_, row) =>
              Array.from({ length: textureColumns }, (_, column) => (
                <SvgImage
                  key={`texture-${row}-${column}`}
                  href={textureSource}
                  x={column * textureTileSize}
                  y={row * textureTileSize}
                  width={textureTileSize}
                  height={textureTileSize}
                  preserveAspectRatio="xMidYMid slice"
                  opacity={1}
                />
              )),
            )}
          </G>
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

function buildTicketShapePath(width: number, height: number, punches: number[]) {
  const ticketBodyPath = [
    "M 0 0",
    `H ${width}`,
    `V ${height}`,
    "H 0",
    "Z",
  ].join(" ");

  const cutoutPaths = [
    buildCirclePath(0, 0, CORNER_RADIUS),
    buildCirclePath(width, 0, CORNER_RADIUS),
    buildCirclePath(0, height, CORNER_RADIUS),
    buildCirclePath(width, height, CORNER_RADIUS),
    ...punches.flatMap((y) => [
      buildCirclePath(0, y, PUNCH_RADIUS),
      buildCirclePath(width, y, PUNCH_RADIUS),
    ]),
  ].join(" ");

  return `${ticketBodyPath} ${cutoutPaths}`.trim();
}

function buildCirclePath(cx: number, cy: number, radius: number) {
  return [
    `M ${cx - radius} ${cy}`,
    `A ${radius} ${radius} 0 1 0 ${cx + radius} ${cy}`,
    `A ${radius} ${radius} 0 1 0 ${cx - radius} ${cy}`,
    "Z",
  ].join(" ");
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

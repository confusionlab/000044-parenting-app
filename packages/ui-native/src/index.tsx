import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, radii, spacing, typography } from "@repo/design-tokens";

const sharedPaperTextureSource: ImageSourcePropType = require("./assets/paper.png");
const maxPaperTabDepth = 6;

export function Surface({
  children,
  tone = "paper",
}: PropsWithChildren<{ tone?: "paper" | "sky" | "sand" | "grass" }>) {
  const background = {
    paper: colors.paper,
    sky: colors.sky,
    sand: colors.sand,
    grass: colors.grass,
  }[tone];
  return <View style={[styles.surface, { backgroundColor: background }]}>{children}</View>;
}

export function PaperBackdrop({
  children,
  opacity = 1,
  textureSource = sharedPaperTextureSource,
}: PropsWithChildren<{ opacity?: number; textureSource?: ImageSourcePropType }>) {
  const [debugStatus, setDebugStatus] = useState<
    "idle" | "loading" | "loaded" | "ended" | "failed"
  >("idle");
  const resolvedPaperSource = Image.resolveAssetSource(textureSource);

  return (
    <View style={styles.paperBackdropRoot}>
      <Image
        resizeMode="cover"
        source={textureSource}
        style={[styles.paperBackdropTexture, { opacity }]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.paperDebugBadge,
          debugStatus === "loaded"
            ? styles.paperDebugBadgeLoaded
            : debugStatus === "failed"
              ? styles.paperDebugBadgeFailed
              : null,
        ]}
      >
        <Text style={styles.paperDebugBadgeText}>
          paper: {resolvedPaperSource?.uri ? "resolved" : "missing"} / {debugStatus}
        </Text>
      </View>
      <View pointerEvents="none" style={styles.paperDebugPreviewFrame}>
        <Image
          resizeMode="cover"
          source={textureSource}
          onLoadStart={() => {
            console.log("PaperBackdrop preview load start");
            setDebugStatus("loading");
          }}
          onLoad={() => {
            console.log("PaperBackdrop preview loaded");
            setDebugStatus("loaded");
          }}
          onLoadEnd={() => {
            console.log("PaperBackdrop preview load end");
            setDebugStatus((current) => (current === "failed" ? current : "ended"));
          }}
          onError={(event) => {
            console.log("PaperBackdrop preview failed", event.nativeEvent);
            setDebugStatus("failed");
          }}
          style={styles.paperDebugPreviewImage}
        />
      </View>
      <View style={styles.paperBackdropContent}>{children}</View>
    </View>
  );
}

export function AppButton({
  label,
  onPress,
  tone = "primary",
}: {
  label: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const palette = {
    primary: { backgroundColor: colors.ink, color: colors.paperStrong },
    secondary: { backgroundColor: colors.sun, color: colors.ink },
    ghost: { backgroundColor: colors.paperStrong, color: colors.ink },
    danger: { backgroundColor: colors.danger, color: colors.paperStrong },
  }[tone];
  return (
    <Pressable onPress={onPress} style={[styles.button, { backgroundColor: palette.backgroundColor }]}>
      <Text style={[styles.buttonLabel, { color: palette.color }]}>{label}</Text>
    </Pressable>
  );
}

export function PaperTabButton({
  active,
  children,
  disabled = false,
  onPress,
  stretch = false,
  style,
  textureOpacity = 1,
  textureSource = sharedPaperTextureSource,
}: PropsWithChildren<{
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  stretch?: boolean;
  style?: StyleProp<ViewStyle>;
  textureOpacity?: number;
  textureSource?: ImageSourcePropType;
}>) {
  const restingOffset = 0;
  const faceOffset = useRef(new Animated.Value(restingOffset)).current;
  const palette = active
    ? {
        face: colors.sun,
        edge: "#9C7422",
        border: "#CC9A1A",
      }
    : {
        face: colors.paperStrong,
        edge: "#C9B89D",
        border: colors.line,
      };

  useEffect(() => {
    faceOffset.stopAnimation();
    Animated.timing(faceOffset, {
      toValue: restingOffset,
      duration: 140,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [faceOffset, restingOffset]);

  function animateFace(toValue: number) {
    faceOffset.stopAnimation();
    Animated.timing(faceOffset, {
      toValue,
      duration: toValue > 0 ? 90 : 140,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => animateFace(maxPaperTabDepth)}
      onPressOut={() => animateFace(restingOffset)}
      style={[stretch ? styles.paperTabStretch : null, style, disabled ? styles.paperTabDisabled : null]}
    >
      <View style={[styles.paperTabRoot, { paddingBottom: maxPaperTabDepth }]}>
        <View
          pointerEvents="none"
          style={[styles.paperTabEdge, { backgroundColor: palette.edge, top: maxPaperTabDepth }]}
        />
        <Animated.View
          style={[
            styles.paperTabFace,
            {
              backgroundColor: palette.face,
              borderColor: palette.border,
              transform: [{ translateY: faceOffset }],
            },
          ]}
        >
          {textureSource ? (
            <Image
              resizeMode="cover"
              source={textureSource}
              onLoad={() => console.log("PaperTabButton texture loaded")}
              onError={(event) => console.log("PaperTabButton texture failed", event.nativeEvent)}
              style={[styles.paperTexture, { opacity: textureOpacity }]}
            />
          ) : null}
          <View style={styles.paperTabContent}>{children}</View>
        </Animated.View>
      </View>
    </Pressable>
  );
}

export function SectionHeading({
  title,
  caption,
}: {
  title: string;
  caption?: string;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.heading}>{title}</Text>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

export function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.md,
  },
  paperBackdropRoot: {
    flex: 1,
    position: "relative",
  },
  paperBackdropTexture: {
    ...StyleSheet.absoluteFillObject,
  },
  paperBackdropContent: {
    flex: 1,
  },
  paperDebugBadge: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    zIndex: 50,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: "rgba(32, 48, 66, 0.72)",
  },
  paperDebugBadgeLoaded: {
    backgroundColor: "rgba(46, 139, 87, 0.88)",
  },
  paperDebugBadgeFailed: {
    backgroundColor: "rgba(200, 85, 85, 0.92)",
  },
  paperDebugBadgeText: {
    color: colors.paperStrong,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  paperDebugPreviewFrame: {
    position: "absolute",
    top: spacing.xl + spacing.md,
    right: spacing.sm,
    zIndex: 49,
    width: 88,
    height: 88,
    borderRadius: radii.md,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: colors.coral,
    backgroundColor: colors.paperStrong,
  },
  paperDebugPreviewImage: {
    width: "100%",
    height: "100%",
  },
  button: {
    borderRadius: radii.pill,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  buttonLabel: {
    fontWeight: "700",
    fontSize: typography.body.fontSize,
  },
  paperTabStretch: {
    flex: 1,
  },
  paperTabDisabled: {
    opacity: 0.68,
  },
  paperTabRoot: {
    position: "relative",
  },
  paperTabEdge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.pill,
  },
  paperTabFace: {
    minHeight: 48,
    borderRadius: radii.pill,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  paperTexture: {
    ...StyleSheet.absoluteFillObject,
  },
  paperTabContent: {
    minHeight: 24,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.xs,
  },
  heading: {
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
    color: colors.ink,
  },
  caption: {
    fontSize: typography.small.fontSize,
    color: colors.inkSoft,
  },
  pill: {
    alignSelf: "flex-start",
    borderRadius: radii.pill,
    backgroundColor: colors.sky,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pillText: {
    color: colors.ink,
    fontWeight: "700",
    fontSize: typography.small.fontSize,
  },
});

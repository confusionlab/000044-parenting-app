import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, radii, spacing, typography } from "@repo/design-tokens";

const sharedPaperTextureSource: ImageSourcePropType = require("./assets/paper.png");
const maxPaperTabDepth = 6;
const PaperTextureContext = createContext<ImageSourcePropType | null>(null);

function usePaperTextureSource(textureSource?: ImageSourcePropType) {
  const providedTextureSource = useContext(PaperTextureContext);
  return textureSource ?? providedTextureSource ?? sharedPaperTextureSource;
}

export function PaperTextureProvider({
  children,
  textureSource,
}: PropsWithChildren<{ textureSource: ImageSourcePropType }>) {
  return (
    <PaperTextureContext.Provider value={textureSource}>
      {children}
    </PaperTextureContext.Provider>
  );
}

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
  return (
    <View style={[styles.surface, { backgroundColor: background }]}>
      {children}
    </View>
  );
}

export function PaperBackdrop({
  children,
  opacity = 1,
  textureSource,
  style,
}: PropsWithChildren<{
  opacity?: number;
  textureSource?: ImageSourcePropType;
  style?: StyleProp<ViewStyle>;
}>) {
  const resolvedTextureSource = usePaperTextureSource(textureSource);
  const [backdropSize, setBackdropSize] = useState({ width: 0, height: 0 });

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if (width === backdropSize.width && height === backdropSize.height) {
      return;
    }
    setBackdropSize({ width, height });
  }

  return (
    <View style={[styles.paperBackdropRoot, style]} onLayout={handleLayout}>
      {resolvedTextureSource ? (
        <Image
          pointerEvents="none"
          resizeMode="repeat"
          source={resolvedTextureSource}
          style={[
            styles.paperBackdropTexture,
            {
              opacity,
              width: backdropSize.width || undefined,
              height: backdropSize.height || undefined,
            },
          ]}
        />
      ) : null}
      {children ? <View style={styles.paperBackdropContent}>{children}</View> : null}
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
    primary: {
      backgroundColor: colors.ink,
      color: colors.paperStrong,
    },
    secondary: {
      backgroundColor: colors.sun,
      color: colors.ink,
    },
    ghost: {
      backgroundColor: colors.paperStrong,
      color: colors.ink,
    },
    danger: {
      backgroundColor: colors.danger,
      color: colors.paperStrong,
    },
  }[tone];
  const textureSource = usePaperTextureSource();

  return (
    <Pressable onPress={onPress} style={styles.button}>
      <View style={[styles.buttonBackground, { backgroundColor: palette.backgroundColor }]}>
        <Image
          resizeMode="repeat"
          source={textureSource}
          style={styles.buttonTexture}
        />
        <View style={styles.buttonContent}>
          <Text style={[styles.buttonLabel, { color: palette.color }]}>
            {label}
          </Text>
        </View>
      </View>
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
  textureSource,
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
  const resolvedTextureSource = usePaperTextureSource(textureSource);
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
      style={[
        stretch ? styles.paperTabStretch : null,
        style,
        disabled ? styles.paperTabDisabled : null,
      ]}
    >
      <View style={[styles.paperTabRoot, { paddingBottom: maxPaperTabDepth }]}>
        <View
          pointerEvents="none"
          style={[
            styles.paperTabEdge,
            { backgroundColor: palette.edge, top: maxPaperTabDepth },
          ]}
        >
          {resolvedTextureSource ? (
            <Image
              resizeMode="repeat"
              source={resolvedTextureSource}
              style={styles.paperTabEdgeTexture}
            />
          ) : null}
        </View>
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
          {resolvedTextureSource ? (
            <Image
              resizeMode="repeat"
              source={resolvedTextureSource}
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
    position: "absolute",
    top: 0,
    left: 0,
  },
  paperBackdropContent: {
    flex: 1,
  },
  button: {
    borderRadius: radii.pill,
    overflow: "hidden",
  },
  buttonBackground: {
    position: "relative",
    borderRadius: radii.pill,
    paddingVertical: 12,
    paddingHorizontal: 16,
    overflow: "hidden",
  },
  buttonTexture: {
    ...StyleSheet.absoluteFillObject,
    mixBlendMode: "overlay",
  },
  buttonContent: {
    alignItems: "center",
    justifyContent: "center",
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
    overflow: "hidden",
  },
  paperTabEdgeTexture: {
    ...StyleSheet.absoluteFillObject,
    mixBlendMode: "color",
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
    mixBlendMode: "overlay",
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

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type PropsWithChildren,
} from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  View,
  type LayoutChangeEvent,
  type ImageSourcePropType,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import {
  colors,
  radii,
  resolveNativeFontFamily,
  spacing,
  typography,
} from "@repo/design-tokens";

const sharedPaperTextureSource: ImageSourcePropType = require("./assets/paper.png");
const maxPaperTabDepth = 6;
const PaperTextureContext = createContext<ImageSourcePropType | null>(null);

function adjustHexColor(hex: string, amount: number) {
  const normalized = hex.replace("#", "");
  const expanded =
    normalized.length === 3
      ? normalized
          .split("")
          .map((part) => `${part}${part}`)
          .join("")
      : normalized;

  if (!/^[\da-fA-F]{6}$/.test(expanded)) {
    return hex;
  }

  const channels = expanded.match(/.{2}/g);
  if (!channels) {
    return hex;
  }

  const adjusted = channels
    .map((channel) => {
      const value = Number.parseInt(channel, 16);
      const nextValue = Math.max(
        0,
        Math.min(255, Math.round(value + 255 * amount)),
      );
      return nextValue.toString(16).padStart(2, "0");
    })
    .join("");

  return `#${adjusted}`;
}

function usePaperTextureSource(textureSource?: ImageSourcePropType) {
  const providedTextureSource = useContext(PaperTextureContext);
  return textureSource ?? providedTextureSource ?? sharedPaperTextureSource;
}

type AppTextProps = ComponentProps<typeof RNText>;
type AppTextInputProps = ComponentProps<typeof RNTextInput>;

export function AppText({ style, ...props }: AppTextProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  const fontFamily =
    flattenedStyle?.fontFamily ??
    resolveNativeFontFamily(flattenedStyle?.fontWeight);

  return <RNText {...props} style={[style, { fontFamily }]} />;
}

export function AppTextInput({ style, ...props }: AppTextInputProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  const fontFamily =
    flattenedStyle?.fontFamily ??
    resolveNativeFontFamily(flattenedStyle?.fontWeight);

  return <RNTextInput {...props} style={[style, { fontFamily }]} />;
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
  size = "md",
  leading,
  style,
  faceStyle,
  contentStyle,
  faceColor,
  textColor,
  labelStyle,
}: {
  label: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "ghost" | "danger" | "accent";
  size?: "sm" | "md" | "lg";
  leading?: ReactNode;
  style?: StyleProp<ViewStyle>;
  faceStyle?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  faceColor?: string;
  textColor?: string;
  labelStyle?: StyleProp<TextStyle>;
}) {
  const palette = {
    primary: {
      face: colors.ink,
      color: colors.paperStrong,
    },
    secondary: {
      face: colors.sun,
      color: colors.ink,
    },
    ghost: {
      face: colors.paperStrong,
      color: colors.ink,
    },
    danger: {
      face: colors.danger,
      color: colors.paperStrong,
    },
    accent: {
      face: "#F0AF00",
      color: colors.paperStrong,
    },
  }[tone];
  const resolvedFaceColor = faceColor ?? palette.face;
  const resolvedTextColor = textColor ?? palette.color;
  const edgeColor = adjustHexColor(resolvedFaceColor, -0.28);
  const borderColor = adjustHexColor(resolvedFaceColor, -0.12);
  const sizeStyle = {
    sm: styles.buttonBackgroundSm,
    md: styles.buttonBackgroundMd,
    lg: styles.buttonBackgroundLg,
  }[size];
  const labelSizeStyle = {
    sm: styles.buttonLabelSm,
    md: styles.buttonLabelMd,
    lg: styles.buttonLabelLg,
  }[size];
  const textureSource = usePaperTextureSource();
  const restingOffset = 0;
  const faceOffset = useRef(new Animated.Value(restingOffset)).current;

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
      onPress={onPress}
      onPressIn={() => animateFace(maxPaperTabDepth)}
      onPressOut={() => animateFace(restingOffset)}
      style={[styles.button, style]}
    >
      <View style={[styles.buttonRoot, { paddingBottom: maxPaperTabDepth }]}>
        <View
          pointerEvents="none"
          style={[
            styles.buttonEdge,
            { backgroundColor: edgeColor, top: maxPaperTabDepth },
          ]}
        >
          {textureSource ? (
            <Image
              resizeMode="repeat"
              source={textureSource}
              style={styles.buttonEdgeTexture}
            />
          ) : null}
        </View>
        <Animated.View
          style={[
            styles.buttonFace,
            sizeStyle,
            {
              backgroundColor: resolvedFaceColor,
              borderColor,
              transform: [{ translateY: faceOffset }],
            },
            faceStyle,
          ]}
        >
          {textureSource ? (
            <Image
              resizeMode="repeat"
              source={textureSource}
              style={styles.buttonTexture}
            />
          ) : null}
          <View style={[styles.buttonContent, contentStyle]}>
            {leading}
            <AppText
              style={[
                styles.buttonLabel,
                labelSizeStyle,
                { color: resolvedTextColor },
                labelStyle,
              ]}
            >
              {label}
            </AppText>
          </View>
        </Animated.View>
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
  activePalette,
  faceStyle,
  contentStyle,
}: PropsWithChildren<{
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  stretch?: boolean;
  style?: StyleProp<ViewStyle>;
  textureOpacity?: number;
  textureSource?: ImageSourcePropType;
  activePalette?: {
    face: string;
    edge: string;
    border: string;
  };
  faceStyle?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}>) {
  const restingOffset = 0;
  const faceOffset = useRef(new Animated.Value(restingOffset)).current;
  const resolvedTextureSource = usePaperTextureSource(textureSource);
  const palette = active
    ? (activePalette ?? {
        face: colors.sun,
        edge: "#9C7422",
        border: "#CC9A1A",
      })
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
            faceStyle,
          ]}
        >
          {resolvedTextureSource ? (
            <Image
              resizeMode="repeat"
              source={resolvedTextureSource}
              style={[styles.paperTexture, { opacity: textureOpacity }]}
            />
          ) : null}
          <View style={[styles.paperTabContent, contentStyle]}>{children}</View>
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
      <AppText style={styles.heading}>{title}</AppText>
      {caption ? <AppText style={styles.caption}>{caption}</AppText> : null}
    </View>
  );
}

export function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <AppText style={styles.pillText}>{text}</AppText>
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
  },
  buttonRoot: {
    position: "relative",
  },
  buttonEdge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.pill,
    overflow: "hidden",
  },
  buttonEdgeTexture: {
    ...StyleSheet.absoluteFillObject,
    mixBlendMode: "overlay",
  },
  buttonFace: {
    position: "relative",
    minHeight: 44,
    borderRadius: radii.pill,
    borderWidth: 1,
    overflow: "hidden",
  },
  buttonBackgroundSm: {
    minHeight: 34,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  buttonBackgroundMd: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  buttonBackgroundLg: {
    minHeight: 62,
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  buttonTexture: {
    ...StyleSheet.absoluteFillObject,
    mixBlendMode: "overlay",
  },
  buttonContent: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.xs,
  },
  buttonLabel: {
    fontWeight: "700",
  },
  buttonLabelSm: {
    fontSize: 16,
    lineHeight: 18,
  },
  buttonLabelMd: {
    fontSize: typography.body.fontSize,
    lineHeight: 20,
  },
  buttonLabelLg: {
    fontSize: 24,
    lineHeight: 28,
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

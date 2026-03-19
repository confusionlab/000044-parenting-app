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
  type ImageStyle,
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
import sharedPaperTextureDarkSource from "./assets/paper-dark.png";
import sharedPaperTextureLightSource from "./assets/paper-light.png";

const maxPaperTabDepth = 6;
const defaultPaperTextureOpacity = 1;
type PaperTextureBlendMode = "hard-light" | "overlay";
type PaperTextureSet = {
  backdrop: ImageSourcePropType;
  light: ImageSourcePropType;
  dark: ImageSourcePropType;
};
const defaultPaperTextures: PaperTextureSet = {
  backdrop: sharedPaperTextureLightSource,
  light: sharedPaperTextureLightSource,
  dark: sharedPaperTextureDarkSource,
};
const PaperTextureContext = createContext<PaperTextureSet>(defaultPaperTextures);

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

function resolvePaperTextureBlendMode(color: string): PaperTextureBlendMode {
  const normalized = color.replace("#", "");
  const expanded =
    normalized.length === 3
      ? normalized
          .split("")
          .map((part) => `${part}${part}`)
          .join("")
      : normalized;

  if (!/^[\da-fA-F]{6}$/.test(expanded)) {
    return "overlay";
  }

  const channels = expanded.match(/.{2}/g);
  if (!channels) {
    return "overlay";
  }

  const [red, green, blue] = channels.map((channel) =>
    Number.parseInt(channel, 16) / 255,
  );
  const linearize = (value: number) =>
    value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;

  const luminance =
    0.2126 * linearize(red!) +
    0.7152 * linearize(green!) +
    0.0722 * linearize(blue!);

  return luminance >= 0.7 ? "overlay" : "hard-light";
}

function resolvePaperTextureLayerBlendStyle(
  blendMode: PaperTextureBlendMode,
): StyleProp<ImageStyle> {
  return (blendMode === "hard-light"
    ? styles.paperTextureLayerBurn
    : styles.paperTextureLayerOverlay) as StyleProp<ImageStyle>;
}

function PaperTextureLayer({
  backgroundColor,
  textureSource,
  lightTextureSource,
  darkTextureSource,
  opacity = defaultPaperTextureOpacity,
  radius,
  style,
  width,
  height,
}: {
  backgroundColor: string;
  textureSource: ImageSourcePropType | null;
  lightTextureSource: ImageSourcePropType;
  darkTextureSource: ImageSourcePropType;
  opacity?: number;
  radius?: number;
  style?: StyleProp<ImageStyle>;
  width?: number;
  height?: number;
}) {
  const blendMode = resolvePaperTextureBlendMode(backgroundColor);
  const resolvedTextureSource =
    textureSource ?? (blendMode === "overlay" ? lightTextureSource : darkTextureSource);

  if (!resolvedTextureSource) {
    return null;
  }

  return (
    <Image
      resizeMode="repeat"
      source={resolvedTextureSource}
      style={[
        styles.paperTextureLayer,
        resolvePaperTextureLayerBlendStyle(blendMode),
        {
          opacity,
          borderRadius: radius,
          width,
          height,
        },
        style,
      ]}
    />
  );
}

function usePaperTextures() {
  return useContext(PaperTextureContext);
}

type AppTextProps = ComponentProps<typeof RNText>;
type AppTextInputProps = ComponentProps<typeof RNTextInput>;

function resolveAppTextStyle(style: StyleProp<TextStyle>) {
  const flattenedStyle = StyleSheet.flatten(style);

  if (flattenedStyle?.fontFamily) {
    return flattenedStyle;
  }

  const { fontWeight, ...restStyle } = flattenedStyle ?? {};
  return {
    ...restStyle,
    fontFamily: resolveNativeFontFamily(fontWeight),
  };
}

export function AppText({ style, ...props }: AppTextProps) {
  return <RNText {...props} style={resolveAppTextStyle(style)} />;
}

export function AppTextInput({ style, ...props }: AppTextInputProps) {
  return <RNTextInput {...props} style={resolveAppTextStyle(style)} />;
}

export function PaperTextureProvider({
  children,
  textureSource,
  lightTextureSource,
  darkTextureSource,
}: PropsWithChildren<{
  textureSource?: ImageSourcePropType;
  lightTextureSource?: ImageSourcePropType;
  darkTextureSource?: ImageSourcePropType;
}>) {
  const sharedTextureSource = textureSource ?? null;
  const value = {
    backdrop:
      sharedTextureSource ??
      lightTextureSource ??
      darkTextureSource ??
      defaultPaperTextures.backdrop,
    light:
      lightTextureSource ??
      sharedTextureSource ??
      darkTextureSource ??
      defaultPaperTextures.light,
    dark:
      darkTextureSource ??
      sharedTextureSource ??
      lightTextureSource ??
      defaultPaperTextures.dark,
  };

  return (
    <PaperTextureContext.Provider value={value}>
      {children}
    </PaperTextureContext.Provider>
  );
}

export function Surface({
  children,
  tone = "paper",
}: PropsWithChildren<{ tone?: "paper" | "sky" | "sand" | "grass" }>) {
  const background = {
    paper: colors.sandLight,
    sky: colors.sky,
    sand: colors.sand,
    grass: colors.grass,
  }[tone];
  return (
    <PaperPanel backgroundColor={background} style={styles.surface}>
      {children}
    </PaperPanel>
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
  const textures = usePaperTextures();
  const resolvedTextureSource = textureSource ?? textures.backdrop;
  const [backdropSize, setBackdropSize] = useState({ width: 0, height: 0 });

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if ((width === 0 || height === 0) && backdropSize.width > 0 && backdropSize.height > 0) {
      return;
    }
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

export function PaperPanel({
  children,
  backgroundColor = colors.sandLight,
  radius = radii.lg,
  textureOpacity = defaultPaperTextureOpacity,
  textureSource,
  height,
  style,
  width,
}: PropsWithChildren<{
  backgroundColor?: string;
  radius?: number;
  textureOpacity?: number;
  textureSource?: ImageSourcePropType;
  height?: ViewStyle["height"];
  style?: StyleProp<ViewStyle>;
  width?: ViewStyle["width"];
}>) {
  const textures = usePaperTextures();
  const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if ((width === 0 || height === 0) && panelSize.width > 0 && panelSize.height > 0) {
      return;
    }
    if (width === panelSize.width && height === panelSize.height) {
      return;
    }
    setPanelSize({ width, height });
  }

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.paperPanel,
        {
          backgroundColor,
          borderRadius: radius,
          width,
          height,
        },
        style,
      ]}
    >
      <PaperTextureLayer
        backgroundColor={backgroundColor}
        textureSource={textureSource ?? null}
        lightTextureSource={textures.light}
        darkTextureSource={textures.dark}
        opacity={textureOpacity}
        radius={radius}
        width={panelSize.width || undefined}
        height={panelSize.height || undefined}
      />
      {children ? <View style={styles.paperPanelContent}>{children}</View> : null}
    </View>
  );
}

export function AppButton({
  label,
  accessibilityLabel,
  onPress,
  tone = "primary",
  size = "md",
  fill = false,
  shape = "pill",
  disabled = false,
  leading,
  style,
  faceStyle,
  contentStyle,
  faceColor,
  textColor,
  labelStyle,
}: {
  label?: string;
  accessibilityLabel?: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "ghost" | "danger" | "accent";
  size?: "sm" | "md" | "lg";
  fill?: boolean;
  shape?: "pill" | "circle";
  disabled?: boolean;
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
      face: colors.sandLight,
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
  const circleSizeStyle = {
    sm: styles.buttonCircleSm,
    md: styles.buttonCircleMd,
    lg: styles.buttonCircleLg,
  }[size];
  const textures = usePaperTextures();
  const restingOffset = 0;
  const faceOffset = useRef(new Animated.Value(restingOffset)).current;
  const isCircle = shape === "circle";
  const circleShapeStyle = isCircle ? styles.buttonFaceCircle : null;
  const resolvedAccessibilityLabel = accessibilityLabel ?? label;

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
      accessibilityLabel={resolvedAccessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        if (!disabled) {
          animateFace(maxPaperTabDepth);
        }
      }}
      onPressOut={() => {
        if (!disabled) {
          animateFace(restingOffset);
        }
      }}
      style={[
        styles.button,
        fill ? styles.buttonFill : null,
        disabled ? styles.buttonDisabled : null,
        style,
      ]}
    >
      <View
        style={[
          styles.buttonRoot,
          fill ? styles.buttonRootFill : null,
          { paddingBottom: maxPaperTabDepth },
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.buttonEdge,
            fill ? styles.buttonEdgeFill : null,
            isCircle ? styles.buttonEdgeCircle : null,
            { backgroundColor: edgeColor, top: maxPaperTabDepth },
          ]}
        >
          <PaperTextureLayer
            backgroundColor={edgeColor}
            textureSource={null}
            lightTextureSource={textures.light}
            darkTextureSource={textures.dark}
            style={styles.buttonEdgeTexture}
          />
        </View>
        <Animated.View
          style={[
            styles.buttonFace,
            sizeStyle,
            isCircle ? circleSizeStyle : null,
            circleShapeStyle,
            fill ? styles.buttonFaceFill : null,
            {
              backgroundColor: resolvedFaceColor,
              borderColor,
              transform: [{ translateY: faceOffset }],
            },
            faceStyle,
          ]}
        >
          <PaperTextureLayer
            backgroundColor={resolvedFaceColor}
            textureSource={null}
            lightTextureSource={textures.light}
            darkTextureSource={textures.dark}
            style={styles.buttonTexture}
          />
          <View
            style={[
              styles.buttonContent,
              fill ? styles.buttonContentFill : null,
              isCircle ? styles.buttonContentIconOnly : null,
              contentStyle,
            ]}
          >
            {leading ? <View style={styles.buttonLeading}>{leading}</View> : null}
            {label ? (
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
            ) : null}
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
  const textures = usePaperTextures();
  const palette = active
    ? (activePalette ?? {
        face: colors.sun,
        edge: "#9C7422",
        border: "#CC9A1A",
      })
    : {
        face: colors.sandLight,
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
          <PaperTextureLayer
            backgroundColor={palette.edge}
            textureSource={textureSource ?? null}
            lightTextureSource={textures.light}
            darkTextureSource={textures.dark}
            style={styles.paperTabEdgeTexture}
          />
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
          <PaperTextureLayer
            backgroundColor={palette.face}
            textureSource={textureSource ?? null}
            lightTextureSource={textures.light}
            darkTextureSource={textures.dark}
            opacity={textureOpacity}
            style={styles.paperTexture}
          />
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
  paperPanel: {
    position: "relative",
    overflow: "hidden",
  },
  paperTextureLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  paperTextureLayerBurn: {
    mixBlendMode: "hard-light",
  },
  paperTextureLayerOverlay: {
    mixBlendMode: "overlay",
  },
  paperPanelContent: {
    position: "relative",
  },
  button: {
    borderRadius: radii.pill,
    alignSelf: "flex-start",
  },
  buttonFill: {
    alignSelf: "stretch",
  },
  buttonDisabled: {
    opacity: 0.52,
  },
  buttonRoot: {
    position: "relative",
  },
  buttonRootFill: {
    width: "100%",
  },
  buttonEdge: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.pill,
    overflow: "hidden",
  },
  buttonEdgeFill: {
    width: "100%",
  },
  buttonEdgeCircle: {
    borderRadius: 999,
  },
  buttonEdgeTexture: {
    ...StyleSheet.absoluteFillObject,
  },
  buttonFace: {
    position: "relative",
    borderRadius: radii.pill,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  buttonFaceFill: {
    width: "100%",
    alignItems: "stretch",
  },
  buttonFaceCircle: {
    borderRadius: 999,
  },
  buttonBackgroundSm: {
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  buttonBackgroundMd: {
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  buttonBackgroundLg: {
    minHeight: 88,
    paddingVertical: 20,
    paddingHorizontal: 22,
  },
  buttonCircleSm: {
    width: 40,
    height: 40,
    minWidth: 40,
    minHeight: 40,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  buttonCircleMd: {
    width: 52,
    height: 52,
    minWidth: 52,
    minHeight: 52,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  buttonCircleLg: {
    width: 74,
    height: 74,
    minWidth: 74,
    minHeight: 74,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  buttonTexture: {
    ...StyleSheet.absoluteFillObject,
  },
  buttonContent: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.xs,
  },
  buttonContentFill: {
    width: "100%",
  },
  buttonContentIconOnly: {
    gap: 0,
  },
  buttonLeading: {
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLabel: {
    fontWeight: "700",
    flexShrink: 1,
    textAlign: "center",
  },
  buttonLabelSm: {
    fontSize: 16,
    lineHeight: 20,
  },
  buttonLabelMd: {
    fontSize: 18,
    lineHeight: 22,
  },
  buttonLabelLg: {
    fontSize: 38,
    lineHeight: 44,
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

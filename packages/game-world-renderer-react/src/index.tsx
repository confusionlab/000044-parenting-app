import { useEffect, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";

import { colors, radii, spacing } from "@repo/design-tokens";
import type { CompiledWorldManifest, MapDefinition } from "../../game-world-schema/src/index";
import {
  applyConfigurableSlots,
  createInitialWorldState,
  getVisibleObjects,
  runTapInteraction,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import { getObjectColor, getObjectLabel } from "./presentation";

type GameWorldRendererProps = {
  manifest: CompiledWorldManifest;
  unlockedIds: string[];
  slotValues?: Record<string, string | boolean>;
  onNavigate?: (worldId: string) => void;
  immersive?: boolean;
  ambientLines?: string[];
};

type WorldMapProps = {
  map: MapDefinition;
  activeWorldId: string;
  onSelectWorld: (worldId: string) => void;
};

type ViewportSize = {
  width: number;
  height: number;
};

type WorldOffset = {
  x: number;
  y: number;
};

const characterBanterLines = [
  "I am just a tiny test friend for now.",
  "Tap the world and I will wander through the story with you.",
  "One day I will be a real ripe character.",
] as const;

function getObjectStyle(
  object: CompiledWorldManifest["objects"][number],
  state: WorldRuntimeState,
): ViewStyle {
  const position = state.positions[object.id] ?? { x: object.x, y: object.y };
  const isLit = Object.values(object.states).includes("lit") || state.states.lantern === "lit";
  return {
    position: "absolute",
    left: position.x,
    top: position.y,
    width: object.width,
    height: object.height,
    borderRadius: radii.md,
    backgroundColor: getObjectColor(object),
    borderWidth: 2,
    borderColor: isLit ? colors.sun : colors.paperStrong,
    padding: spacing.sm,
    justifyContent: "flex-end",
  };
}

function clampAxis(offset: number, viewport: number, world: number) {
  if (viewport >= world) {
    return (viewport - world) / 2;
  }

  const min = viewport - world;
  const max = 0;
  return Math.min(max, Math.max(min, offset));
}

function clampOffset(offset: WorldOffset, viewport: ViewportSize, world: { width: number; height: number }) {
  return {
    x: clampAxis(offset.x, viewport.width, world.width),
    y: clampAxis(offset.y, viewport.height, world.height),
  };
}

function getInitialOffset(viewport: ViewportSize, world: { width: number; height: number }) {
  return clampOffset(
    {
      x: (viewport.width - world.width) / 2,
      y: (viewport.height - world.height) / 2,
    },
    viewport,
    world,
  );
}

export function GameWorldRenderer({
  manifest,
  unlockedIds,
  slotValues = {},
  onNavigate,
  immersive = false,
  ambientLines = [],
}: GameWorldRendererProps) {
  const runtimeManifest = useMemo(
    () => applyConfigurableSlots(manifest, slotValues),
    [manifest, slotValues],
  );
  const [state, setState] = useState(() => createInitialWorldState(runtimeManifest));
  const [viewport, setViewport] = useState<ViewportSize>({ width: 0, height: 0 });
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const [ambientBeatIndex, setAmbientBeatIndex] = useState(0);
  const [ambientSequenceDone, setAmbientSequenceDone] = useState(ambientLines.length === 0);
  const [banterIndex, setBanterIndex] = useState<number | null>(null);
  const panStartRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const dragDistanceRef = useRef(0);
  const viewportRef = useRef<ViewportSize>({ width: 0, height: 0 });
  const cameraInitializedRef = useRef(false);

  useEffect(() => {
    setState(createInitialWorldState(runtimeManifest));
  }, [runtimeManifest]);

  useEffect(() => {
    setAmbientBeatIndex(0);
    setAmbientSequenceDone(ambientLines.length === 0);
    setBanterIndex(null);
  }, [ambientLines, manifest.id]);

  useEffect(() => {
    cameraInitializedRef.current = false;
    const nextViewport = viewportRef.current;
    if (nextViewport.width === 0 || nextViewport.height === 0) {
      setOffset({ x: 0, y: 0 });
      panStartRef.current = { x: 0, y: 0 };
      return;
    }

    const nextOffset = getInitialOffset(nextViewport, {
      width: runtimeManifest.width,
      height: runtimeManifest.height,
    });
    cameraInitializedRef.current = true;
    setOffset(nextOffset);
    panStartRef.current = nextOffset;
  }, [manifest.id, runtimeManifest.height, runtimeManifest.width]);

  const visibleObjects = getVisibleObjects(runtimeManifest, state, unlockedIds);
  const worldBounds = { width: runtimeManifest.width, height: runtimeManifest.height };
  const activeAmbientLine = !ambientSequenceDone ? ambientLines[ambientBeatIndex] ?? null : null;
  const activeBanterLine = banterIndex === null ? null : characterBanterLines[banterIndex] ?? null;
  const activeLine = state.lastLine ?? activeAmbientLine ?? activeBanterLine;

  const advanceAmbientDialogue = () => {
    if (state.lastLine || ambientSequenceDone) {
      return;
    }

    if (ambientBeatIndex < ambientLines.length - 1) {
      setAmbientBeatIndex((current) => Math.min(current + 1, ambientLines.length - 1));
      return;
    }

    setAmbientSequenceDone(true);
    setBanterIndex(null);
  };

  const handleCharacterTap = () => {
    if (!ambientSequenceDone) {
      advanceAmbientDialogue();
      return;
    }

    setBanterIndex((current) => (current === null ? 0 : (current + 1) % characterBanterLines.length));
  };

  const handleObjectTap = (objectId: string) => {
    const result = runTapInteraction(runtimeManifest, state, objectId, unlockedIds);
    setState(result.state);
    if (result.state.navigationTargetWorldId) {
      onNavigate?.(result.state.navigationTargetWorldId);
    }
  };

  const handleWorldTap = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    const characterDx = locationX - viewport.width / 2;
    const characterDy = locationY - viewport.height / 2;
    const characterRadius = 48;

    if ((characterDx * characterDx) + (characterDy * characterDy) <= characterRadius * characterRadius) {
      handleCharacterTap();
      return;
    }

    const worldX = locationX - offset.x;
    const worldY = locationY - offset.y;
    const tappedObject = [...visibleObjects].reverse().find((object) => {
      const position = state.positions[object.id] ?? { x: object.x, y: object.y };
      return (
        worldX >= position.x &&
        worldX <= position.x + object.width &&
        worldY >= position.y &&
        worldY <= position.y + object.height
      );
    });

    if (tappedObject) {
      handleObjectTap(tappedObject.id);
      return;
    }

    advanceAmbientDialogue();
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: () => {
          dragDistanceRef.current = 0;
          panStartRef.current = offset;
        },
        onPanResponderMove: (_event, gestureState) => {
          dragDistanceRef.current = Math.max(Math.abs(gestureState.dx), Math.abs(gestureState.dy));
          setOffset(
            clampOffset(
              {
                x: panStartRef.current.x + gestureState.dx,
                y: panStartRef.current.y + gestureState.dy,
              },
              viewport,
              worldBounds,
            ),
          );
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (event) => {
          if (dragDistanceRef.current > 6) {
            return;
          }
          handleWorldTap(event);
        },
      }),
    [handleWorldTap, offset, viewport, worldBounds.height, worldBounds.width],
  );

  const handleViewportLayout = (event: LayoutChangeEvent) => {
    const nextViewport = {
      width: event.nativeEvent.layout.width,
      height: event.nativeEvent.layout.height,
    };
    viewportRef.current = nextViewport;
    setViewport((current) => (
      current.width === nextViewport.width && current.height === nextViewport.height
        ? current
        : nextViewport
    ));
    setOffset((current) => {
      const nextOffset = !cameraInitializedRef.current
        ? getInitialOffset(nextViewport, worldBounds)
        : clampOffset(current, nextViewport, worldBounds);
      cameraInitializedRef.current = true;
      panStartRef.current = nextOffset;
      return nextOffset;
    });
  };

  return (
    <View
      style={[styles.shell, immersive ? styles.shellImmersive : null]}
      onLayout={handleViewportLayout}
      {...panResponder.panHandlers}
    >
      <View
        pointerEvents="box-none"
        style={[
          styles.world,
          {
            width: runtimeManifest.width,
            height: runtimeManifest.height,
            backgroundColor: runtimeManifest.background.groundColor,
            transform: [{ translateX: offset.x }, { translateY: offset.y }],
          },
        ]}
      >
        <View
          style={[
            styles.sky,
            {
              backgroundColor: runtimeManifest.background.skyColor,
            },
          ]}
        />
        {visibleObjects.map((object) => (
          <View
            key={object.id}
            style={getObjectStyle(object, state)}
          >
            <Text style={styles.objectLabel}>{getObjectLabel(object)}</Text>
          </View>
        ))}
      </View>
      <View pointerEvents="box-none" style={styles.characterLayer}>
        {activeLine ? (
          <View pointerEvents="none" style={styles.characterBubble}>
            <Text style={styles.messageText}>{activeLine}</Text>
          </View>
        ) : null}
        <View style={styles.characterAnchor}>
          <View
            style={[
              styles.characterBody,
              { borderColor: runtimeManifest.background.accentColor },
            ]}
          >
            <View
              style={[
                styles.characterCore,
                { backgroundColor: runtimeManifest.background.accentColor },
              ]}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

export function WorldMap({ map, activeWorldId, onSelectWorld }: WorldMapProps) {
  return (
    <View style={styles.mapShell}>
      {map.nodes.map((node) => {
        const active = node.worldId === activeWorldId;
        return (
          <Pressable
            key={node.id}
            onPress={() => onSelectWorld(node.worldId)}
            style={[
              styles.mapNode,
              {
                left: node.x,
                top: node.y,
                backgroundColor: active ? colors.sun : colors.paperStrong,
              },
            ]}
          >
            <Text style={[styles.mapNodeText, active ? styles.mapNodeTextActive : null]}>{node.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
  },
  shellImmersive: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  sky: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  world: {
    position: "relative",
  },
  characterLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  characterAnchor: {
    alignItems: "center",
    justifyContent: "center",
  },
  characterBody: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    backgroundColor: "rgba(255, 255, 255, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#18314a",
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  characterCore: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  objectLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  characterBubble: {
    position: "absolute",
    top: "50%",
    marginTop: -136,
    marginHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.paper,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    maxWidth: 280,
  },
  messageText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  mapShell: {
    position: "relative",
    minHeight: 260,
    borderRadius: radii.lg,
    backgroundColor: colors.sky,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  mapNode: {
    position: "absolute",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  mapNodeText: {
    color: colors.inkSoft,
    fontWeight: "700",
    fontSize: 13,
  },
  mapNodeTextActive: {
    color: colors.ink,
  },
});

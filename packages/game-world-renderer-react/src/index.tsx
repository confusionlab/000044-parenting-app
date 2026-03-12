import { useEffect, useMemo, useRef, useState } from "react";
import {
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
  return clampOffset({ x: 0, y: 0 }, viewport, world);
}

export function GameWorldRenderer({
  manifest,
  unlockedIds,
  slotValues = {},
  onNavigate,
  immersive = false,
}: GameWorldRendererProps) {
  const runtimeManifest = useMemo(
    () => applyConfigurableSlots(manifest, slotValues),
    [manifest, slotValues],
  );
  const [state, setState] = useState(() => createInitialWorldState(runtimeManifest));
  const [viewport, setViewport] = useState<ViewportSize>({ width: 0, height: 0 });
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const panStartRef = useRef<WorldOffset>({ x: 0, y: 0 });

  useEffect(() => {
    setState(createInitialWorldState(runtimeManifest));
  }, [runtimeManifest]);

  useEffect(() => {
    setOffset((current) => {
      if (viewport.width === 0 || viewport.height === 0) {
        return current;
      }

      return clampOffset(current, viewport, {
        width: runtimeManifest.width,
        height: runtimeManifest.height,
      });
    });
  }, [runtimeManifest.height, runtimeManifest.width, viewport]);

  const visibleObjects = getVisibleObjects(runtimeManifest, state, unlockedIds);
  const worldBounds = { width: runtimeManifest.width, height: runtimeManifest.height };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_event, gestureState) =>
          Math.abs(gestureState.dx) > 4 || Math.abs(gestureState.dy) > 4,
        onMoveShouldSetPanResponderCapture: (_event, gestureState) =>
          Math.abs(gestureState.dx) > 4 || Math.abs(gestureState.dy) > 4,
        onPanResponderGrant: () => {
          panStartRef.current = offset;
        },
        onPanResponderMove: (_event, gestureState) => {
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
      }),
    [offset, viewport, worldBounds.height, worldBounds.width],
  );

  const handleViewportLayout = (event: LayoutChangeEvent) => {
    const nextViewport = {
      width: event.nativeEvent.layout.width,
      height: event.nativeEvent.layout.height,
    };
    setViewport(nextViewport);
    setOffset((current) => {
      const nextOffset = viewport.width === 0 && viewport.height === 0
        ? getInitialOffset(nextViewport, worldBounds)
        : clampOffset(current, nextViewport, worldBounds);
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
          <Pressable
            key={object.id}
            onPress={() => {
              const result = runTapInteraction(runtimeManifest, state, object.id, unlockedIds);
              setState(result.state);
              if (result.state.navigationTargetWorldId) {
                onNavigate?.(result.state.navigationTargetWorldId);
              }
            }}
            style={getObjectStyle(object, state)}
          >
            <Text style={styles.objectLabel}>{getObjectLabel(object)}</Text>
          </Pressable>
        ))}
      </View>
      {state.lastLine ? (
        <View style={styles.messageBubble}>
          <Text style={styles.messageText}>{state.lastLine}</Text>
        </View>
      ) : null}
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
  objectLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  messageBubble: {
    margin: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.paper,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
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

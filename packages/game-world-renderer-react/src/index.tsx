import { useEffect, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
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

type CharacterPosition = {
  x: number;
  y: number;
};

const characterBanterLines = [
  "I am just a tiny test friend for now.",
  "Tap the world and I will wander through the story with you.",
  "One day I will be a real ripe character.",
] as const;
const characterSizePx = 78;
const characterRadiusPx = characterSizePx / 2;
const characterFollowDelayMs = 100;
const characterFollowMaxSpeedPxPerSec = 320;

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

function getDistance(dx: number, dy: number) {
  return Math.max(Math.abs(dx), Math.abs(dy));
}

function clampCharacterPosition(position: CharacterPosition, world: { width: number; height: number }) {
  return {
    x: Math.max(characterRadiusPx, Math.min(world.width - characterRadiusPx, position.x)),
    y: Math.max(characterRadiusPx, Math.min(world.height - characterRadiusPx, position.y)),
  };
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
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const [characterPosition, setCharacterPosition] = useState<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const [ambientBeatIndex, setAmbientBeatIndex] = useState(0);
  const [ambientSequenceDone, setAmbientSequenceDone] = useState(ambientLines.length === 0);
  const [banterIndex, setBanterIndex] = useState<number | null>(null);
  const panStartRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragDistanceRef = useRef(0);
  const viewportRef = useRef<ViewportSize>({ width: 0, height: 0 });
  const cameraInitializedRef = useRef(false);
  const offsetRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const characterPositionRef = useRef<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const characterTargetRef = useRef<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const characterFollowTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const characterFollowFrameRef = useRef<number | null>(null);

  useEffect(() => {
    setState(createInitialWorldState(runtimeManifest));
  }, [runtimeManifest]);

  const getCharacterTargetForOffset = (nextOffset: WorldOffset) =>
    clampCharacterPosition(
      {
        x: (viewportRef.current.width / 2) - nextOffset.x,
        y: (viewportRef.current.height / 2) - nextOffset.y,
      },
      worldBounds,
    );

  const stopCharacterFollow = () => {
    if (characterFollowTimeoutRef.current) {
      clearTimeout(characterFollowTimeoutRef.current);
      characterFollowTimeoutRef.current = null;
    }
    if (characterFollowFrameRef.current !== null) {
      cancelAnimationFrame(characterFollowFrameRef.current);
      characterFollowFrameRef.current = null;
    }
  };

  const startCharacterFollow = () => {
    stopCharacterFollow();

    characterFollowTimeoutRef.current = setTimeout(() => {
      let previousTime = Date.now();

      const tick = () => {
        const now = Date.now();
        const dt = (now - previousTime) / 1000;
        previousTime = now;

        const current = characterPositionRef.current;
        const target = characterTargetRef.current;
        const dx = target.x - current.x;
        const dy = target.y - current.y;
        const distance = Math.hypot(dx, dy);

        if (distance <= 1) {
          const settled = clampCharacterPosition(target, worldBounds);
          characterPositionRef.current = settled;
          setCharacterPosition(settled);
          characterFollowFrameRef.current = null;
          return;
        }

        const maxStep = characterFollowMaxSpeedPxPerSec * dt;
        const step = Math.min(distance, maxStep);
        const progress = step / distance;
        const nextPosition = clampCharacterPosition(
          {
            x: current.x + (dx * progress),
            y: current.y + (dy * progress),
          },
          worldBounds,
        );

        characterPositionRef.current = nextPosition;
        setCharacterPosition(nextPosition);
        characterFollowFrameRef.current = requestAnimationFrame(tick);
      };

      characterFollowFrameRef.current = requestAnimationFrame(tick);
    }, characterFollowDelayMs);
  };

  const setCameraOffset = (nextOffset: WorldOffset) => {
    offsetRef.current = nextOffset;
    setOffset(nextOffset);
    characterTargetRef.current = getCharacterTargetForOffset(nextOffset);
    startCharacterFollow();
  };

  useEffect(() => {
    setAmbientBeatIndex(0);
    setAmbientSequenceDone(ambientLines.length === 0);
    setBanterIndex(null);
  }, [ambientLines, manifest.id]);

  useEffect(() => {
    const nextCharacterPosition = clampCharacterPosition(
      {
        x: runtimeManifest.width / 2,
        y: runtimeManifest.height / 2,
      },
      worldBounds,
    );
    characterPositionRef.current = nextCharacterPosition;
    characterTargetRef.current = nextCharacterPosition;
    setCharacterPosition(nextCharacterPosition);
    stopCharacterFollow();
  }, [manifest.id, runtimeManifest.height, runtimeManifest.width]);

  useEffect(() => () => {
    stopCharacterFollow();
  }, []);

  useEffect(() => {
    cameraInitializedRef.current = false;
    const nextViewport = viewportRef.current;
    if (nextViewport.width === 0 || nextViewport.height === 0) {
      setCameraOffset({ x: 0, y: 0 });
      panStartRef.current = { x: 0, y: 0 };
      return;
    }

    const nextOffset = getInitialOffset(nextViewport, {
      width: runtimeManifest.width,
      height: runtimeManifest.height,
    });
    cameraInitializedRef.current = true;
    setCameraOffset(nextOffset);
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

  const handleWorldTap = (x: number, y: number) => {
    const worldX = x - offsetRef.current.x;
    const worldY = y - offsetRef.current.y;
    const characterDx = worldX - characterPositionRef.current.x;
    const characterDy = worldY - characterPositionRef.current.y;

    if ((characterDx * characterDx) + (characterDy * characterDy) <= characterRadiusPx * characterRadiusPx) {
      handleCharacterTap();
      return;
    }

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

  const handleResponderGrant = (event: GestureResponderEvent) => {
    dragDistanceRef.current = 0;
    panStartRef.current = offsetRef.current;
    touchStartRef.current = {
      x: event.nativeEvent.locationX,
      y: event.nativeEvent.locationY,
    };
  };

  const handleResponderMove = (event: GestureResponderEvent) => {
    const start = touchStartRef.current;
    if (!start) {
      return;
    }

    const dx = event.nativeEvent.locationX - start.x;
    const dy = event.nativeEvent.locationY - start.y;
    dragDistanceRef.current = getDistance(dx, dy);
    setCameraOffset(
      clampOffset(
        {
          x: panStartRef.current.x + dx,
          y: panStartRef.current.y + dy,
        },
        viewportRef.current,
        worldBounds,
      ),
    );
  };

  const handleResponderRelease = (event: GestureResponderEvent) => {
    if (dragDistanceRef.current <= 6) {
      handleWorldTap(event.nativeEvent.locationX, event.nativeEvent.locationY);
    }

    panStartRef.current = offsetRef.current;
    touchStartRef.current = null;
    dragDistanceRef.current = 0;
  };

  const handleViewportLayout = (event: LayoutChangeEvent) => {
    const nextViewport = {
      width: event.nativeEvent.layout.width,
      height: event.nativeEvent.layout.height,
    };
    viewportRef.current = nextViewport;
    const nextOffset = !cameraInitializedRef.current
      ? getInitialOffset(nextViewport, worldBounds)
      : clampOffset(offsetRef.current, nextViewport, worldBounds);
    cameraInitializedRef.current = true;
    panStartRef.current = nextOffset;
    setCameraOffset(nextOffset);
  };

  return (
      <View
        style={[styles.shell, immersive ? styles.shellImmersive : null]}
        onLayout={handleViewportLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleResponderGrant}
        onResponderMove={handleResponderMove}
        onResponderRelease={handleResponderRelease}
        onResponderTerminate={handleResponderRelease}
        onResponderTerminationRequest={() => false}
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
        {activeLine ? (
          <View
            pointerEvents="none"
            style={[
              styles.characterBubble,
              {
                left: characterPosition.x,
                top: characterPosition.y - characterRadiusPx - 82,
              },
            ]}
          >
            <Text style={styles.messageText}>{activeLine}</Text>
          </View>
        ) : null}
        <View
          style={[
            styles.characterAnchor,
            {
              left: characterPosition.x - characterRadiusPx,
              top: characterPosition.y - characterRadiusPx,
            },
          ]}
        >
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
  characterAnchor: {
    position: "absolute",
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
    marginLeft: -120,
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

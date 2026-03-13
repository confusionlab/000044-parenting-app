import { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { colors, radii, spacing } from "@repo/design-tokens";
import {
  materializeCompiledWorldObject,
  type CompiledWorldManifest,
  type MaterializedWorldManifest,
  type MaterializedWorldObject,
  type MapDefinition,
  type ParameterValue,
} from "@repo/game-world-schema";
import {
  applyConfigurableParameters,
  closeMiniGame,
  getApplicableRules,
  getVisibleObjects,
  restoreWorldRuntimeState,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runMiniGameCompletedInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  serializePersistentWorldState,
  type MiniGameCompletion,
  type WorldPersistentState,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import { MiniGameHost, type MiniGameRegistry } from "./mini-games";
import {
  getObjectColor,
  getObjectImageUrl,
  getObjectLabel,
} from "./presentation";
export type { MiniGameComponentProps, MiniGameRegistry } from "./mini-games";

type GameWorldRendererProps = {
  manifest: CompiledWorldManifest;
  unlockedIds: string[];
  parameterValues?: Record<string, ParameterValue>;
  initialPersistentState?: WorldPersistentState | null;
  onNavigate?: (worldId: string) => void;
  onRuntimeStateChange?: (state: WorldRuntimeState) => void;
  onPersistentStateChange?: (state: WorldPersistentState) => void;
  miniGameRegistry?: MiniGameRegistry;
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

type RuntimeManifest = CompiledWorldManifest | MaterializedWorldManifest;
type WorldObject = MaterializedWorldObject;

const characterBanterLines = [
  "I am just a tiny test friend for now.",
  "Tap the world and I will wander through the story with you.",
  "One day I will be a real ripe character.",
] as const;
const characterSizePx = 78;
const characterRadiusPx = characterSizePx / 2;
const characterFollowDelayMs = 100;
const characterFollowMaxSpeedPxPerSec = 320;
const objectHitSlopPx = 24;
const defaultDragSnapDistancePx = 96;

function clampAxis(offset: number, viewport: number, world: number) {
  if (viewport >= world) {
    return (viewport - world) / 2;
  }

  const min = viewport - world;
  const max = 0;
  return Math.min(max, Math.max(min, offset));
}

function clampOffset(
  offset: WorldOffset,
  viewport: ViewportSize,
  world: { width: number; height: number },
) {
  return {
    x: clampAxis(offset.x, viewport.width, world.width),
    y: clampAxis(offset.y, viewport.height, world.height),
  };
}

function getInitialOffset(
  viewport: ViewportSize,
  world: { width: number; height: number },
) {
  return clampOffset(
    {
      x: (viewport.width - world.width) / 2,
      y: (viewport.height - world.height) / 2,
    },
    viewport,
    world,
  );
}

function clampCharacterPosition(
  position: CharacterPosition,
  world: { width: number; height: number },
) {
  return {
    x: Math.max(
      characterRadiusPx,
      Math.min(world.width - characterRadiusPx, position.x),
    ),
    y: Math.max(
      characterRadiusPx,
      Math.min(world.height - characterRadiusPx, position.y),
    ),
  };
}

function serializeParameterValues(
  parameterValues: Record<string, ParameterValue>,
) {
  return JSON.stringify(
    Object.entries(parameterValues).sort(([leftKey], [rightKey]) =>
      leftKey.localeCompare(rightKey),
    ),
  );
}

function getWorldSessionKey(
  manifest: CompiledWorldManifest,
  parameterValuesKey: string,
) {
  return `${manifest.id}:${manifest.contentRevision}:${parameterValuesKey}`;
}

function buildInitialWorldState(
  manifest: RuntimeManifest,
  unlockedIds: string[],
  persistedState?: WorldPersistentState | null,
): WorldRuntimeState {
  const initialState = restoreWorldRuntimeState(
    manifest,
    persistedState ?? null,
  );
  const afterEnter = runEnterWorldInteraction(
    manifest,
    initialState,
    unlockedIds,
  );
  return runUnlockGrantedInteraction(manifest, afterEnter.state, unlockedIds)
    .state;
}

function getObjectPosition(object: WorldObject, state: WorldRuntimeState) {
  return state.positions[object.id] ?? { x: object.x, y: object.y };
}

function getDraggableComponent(object: WorldObject) {
  const draggable = object.components.find(
    (component) => component.type === "draggable",
  );
  return draggable?.type === "draggable" ? draggable : null;
}

function getMovementPathPoints(
  manifest: RuntimeManifest,
  object: WorldObject,
) {
  const draggable = getDraggableComponent(object);
  const pathTargetId = draggable?.pathObjectId ?? object.id;
  const pathTargetSource = manifest.objects.find(
    (candidate) => candidate.id === pathTargetId,
  );
  const pathTarget = pathTargetSource
    ? materializeCompiledWorldObject(pathTargetSource)
    : null;
  const movementPath = pathTarget?.components.find(
    (component) => component.type === "movement_path",
  );
  return movementPath?.type === "movement_path" ? movementPath.points : [];
}

function clampObjectPosition(
  object: WorldObject,
  position: { x: number; y: number },
  world: { width: number; height: number },
) {
  return {
    x: Math.max(0, Math.min(world.width - object.width, position.x)),
    y: Math.max(0, Math.min(world.height - object.height, position.y)),
  };
}

function applyDragAxis(
  start: { x: number; y: number },
  candidate: { x: number; y: number },
  axis: string,
) {
  switch (axis) {
    case "x":
      return { x: candidate.x, y: start.y };
    case "y":
      return { x: start.x, y: candidate.y };
    default:
      return candidate;
  }
}

function snapDraggedObjectPosition(
  manifest: RuntimeManifest,
  object: WorldObject,
  candidate: { x: number; y: number },
) {
  const draggable = getDraggableComponent(object);
  if (!draggable?.snapToPath) {
    return candidate;
  }

  const points = getMovementPathPoints(manifest, object);
  if (points.length === 0) {
    return candidate;
  }

  const closestPoint = points.reduce((closest, point) => {
    const currentDistance = Math.hypot(
      candidate.x - point.x,
      candidate.y - point.y,
    );
    const closestDistance = Math.hypot(
      candidate.x - closest.x,
      candidate.y - closest.y,
    );
    return currentDistance < closestDistance ? point : closest;
  });

  const closestDistance = Math.hypot(
    candidate.x - closestPoint.x,
    candidate.y - closestPoint.y,
  );
  if (closestDistance > defaultDragSnapDistancePx) {
    return candidate;
  }

  return closestPoint;
}

function objectIsInteractive(
  manifest: RuntimeManifest,
  object: WorldObject,
) {
  if (getDraggableComponent(object)) {
    return true;
  }

  if (getApplicableRules(manifest, object.id).length > 0) {
    return true;
  }

  return object.components.some((component) => {
    switch (component.type) {
      case "interaction_hotspot":
      case "game_world_item_gate":
      case "navigation_link":
      case "audio_cue":
        return true;
      default:
        return false;
    }
  });
}

function objectHasRenderableSurface(object: WorldObject) {
  return object.components.some((component) => {
    switch (component.type) {
      case "sprite":
      case "label":
      case "interaction_hotspot":
      case "navigation_link":
      case "game_world_item_gate":
      case "play_animation":
      case "rive_actor":
      case "movement_path":
      case "draggable":
      case "audio_cue":
        return true;
      default:
        return false;
    }
  });
}

function getObjectStyle(
  object: WorldObject,
  position: { x: number; y: number },
  selectedInventoryItemId: string | null,
  dragging = false,
): ViewStyle {
  const isRiveActor = object.components.some(
    (component) => component.type === "rive_actor",
  );
  const isMovementObject = object.components.some(
    (component) => component.type === "movement_path",
  );
  const isItemGate = object.components.some(
    (component) => component.type === "game_world_item_gate",
  );
  const isDraggable = getDraggableComponent(object) !== null;

  return {
    position: "absolute",
    left: position.x,
    top: position.y,
    width: object.width,
    height: object.height,
    borderRadius: radii.md,
    overflow: "hidden",
    backgroundColor: getObjectColor(object),
    borderWidth: selectedInventoryItemId ? 3 : 2,
    borderColor:
      dragging || selectedInventoryItemId ? colors.sun : colors.paperStrong,
    padding: spacing.sm,
    justifyContent: "space-between",
    boxShadow: dragging
      ? "0px 8px 16px rgba(24, 49, 74, 0.24)"
      : "0px 8px 12px rgba(24, 49, 74, 0.18)",
    elevation: dragging ? 8 : 5,
    opacity: isRiveActor ? 0.92 : 1,
    borderStyle:
      isMovementObject || isItemGate || isDraggable ? "dashed" : "solid",
    zIndex: dragging ? 20 : 1,
  };
}

function getObjectHint(object: WorldObject) {
  const hotspot = object.components.find(
    (component) => component.type === "interaction_hotspot",
  );
  const draggable = getDraggableComponent(object);
  if (hotspot?.type === "interaction_hotspot") {
    return draggable ? `${hotspot.label} or drag` : hotspot.label;
  }

  const gate = object.components.find(
    (component) => component.type === "game_world_item_gate",
  );
  if (gate?.type === "game_world_item_gate") {
    return `Needs ${gate.requiredItemId}`;
  }

  const navigation = object.components.find(
    (component) => component.type === "navigation_link",
  );
  if (navigation?.type === "navigation_link") {
    return navigation.label;
  }

  const audioCue = object.components.find(
    (component) => component.type === "audio_cue",
  );
  if (audioCue?.type === "audio_cue") {
    return audioCue.label;
  }

  if (draggable) {
    return "Drag";
  }

  return null;
}

function getObjectBadges(object: WorldObject) {
  return object.components.flatMap((component) => {
    switch (component.type) {
      case "rive_actor":
        return ["Rive"];
      case "movement_path":
        return ["Path"];
      case "draggable":
        return ["Drag"];
      case "game_world_item_gate":
        return ["Gate"];
      case "audio_cue":
        return ["Audio"];
      case "unlock_binding":
        return ["Unlock"];
      case "visibility_rule":
        return ["Visible"];
      default:
        return [];
    }
  });
}

function renderObjectContents(
  object: WorldObject,
  badges: string[],
  hint: string | null,
) {
  const imageUrl = getObjectImageUrl(object);

  return (
    <>
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={styles.objectImage}
          resizeMode="cover"
        />
      ) : null}
      {imageUrl ? (
        <View style={[styles.objectImageWash, styles.pointerEventsNone]} />
      ) : null}
      <View style={styles.objectChrome}>
        <View style={styles.objectBadgeRow}>
          {badges.map((badge) => (
            <View key={`${object.id}-${badge}`} style={styles.objectBadge}>
              <Text style={styles.objectBadgeText}>{badge}</Text>
            </View>
          ))}
        </View>
        <View>
          <Text style={styles.objectLabel}>{getObjectLabel(object)}</Text>
          {hint ? <Text style={styles.objectHint}>{hint}</Text> : null}
        </View>
      </View>
    </>
  );
}

export function GameWorldRenderer({
  manifest,
  unlockedIds,
  parameterValues = {},
  initialPersistentState = null,
  onNavigate,
  onRuntimeStateChange,
  onPersistentStateChange,
  miniGameRegistry,
  immersive = false,
  ambientLines = [],
}: GameWorldRendererProps) {
  const parameterValuesKey = serializeParameterValues(parameterValues);
  const ambientLinesKey = JSON.stringify(ambientLines);
  const worldSessionKey = getWorldSessionKey(manifest, parameterValuesKey);
  const runtimeManifest = useMemo(
    () => applyConfigurableParameters(manifest, parameterValues),
    [manifest, parameterValuesKey],
  );
  const [state, setState] = useState(() =>
    buildInitialWorldState(
      runtimeManifest,
      unlockedIds,
      initialPersistentState,
    ),
  );
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const [characterPosition, setCharacterPosition] = useState<CharacterPosition>(
    {
      x: runtimeManifest.width / 2,
      y: runtimeManifest.height / 2,
    },
  );
  const [ambientBeatIndex, setAmbientBeatIndex] = useState(0);
  const [ambientSequenceDone, setAmbientSequenceDone] = useState(
    ambientLines.length === 0,
  );
  const [banterIndex, setBanterIndex] = useState<number | null>(null);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<
    string | null
  >(null);
  const [activeDraggedObjectId, setActiveDraggedObjectId] = useState<
    string | null
  >(null);
  const dragStartPositionRef = useRef<Record<string, { x: number; y: number }>>(
    {},
  );
  const shellRef = useRef<View | null>(null);
  const panStartRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const viewportRef = useRef<ViewportSize>({ width: 0, height: 0 });
  const viewportOriginRef = useRef({ x: 0, y: 0 });
  const cameraInitializedRef = useRef(false);
  const worldSessionKeyRef = useRef(worldSessionKey);
  const offsetRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const previousUnlockedIdsRef = useRef<string[]>(unlockedIds);
  const previousPersistentStateKeyRef = useRef<string | null>(null);
  const characterPositionRef = useRef<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const characterTargetRef = useRef<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const characterFollowTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const characterFollowFrameRef = useRef<number | null>(null);

  const worldBounds = {
    width: runtimeManifest.width,
    height: runtimeManifest.height,
  };

  useEffect(() => {
    if (worldSessionKeyRef.current === worldSessionKey) {
      return;
    }

    worldSessionKeyRef.current = worldSessionKey;
    setState(
      buildInitialWorldState(
        runtimeManifest,
        unlockedIds,
        initialPersistentState,
      ),
    );
    previousUnlockedIdsRef.current = unlockedIds;
    setSelectedInventoryItemId(null);
    setActiveDraggedObjectId(null);
    dragStartPositionRef.current = {};
  }, [initialPersistentState, runtimeManifest, unlockedIds, worldSessionKey]);

  useEffect(() => {
    const previous = previousUnlockedIdsRef.current;
    const newUnlocks = unlockedIds.filter(
      (unlockId) => !previous.includes(unlockId),
    );
    if (newUnlocks.length === 0) {
      previousUnlockedIdsRef.current = unlockedIds;
      return;
    }

    setState(
      (current) =>
        runUnlockGrantedInteraction(
          runtimeManifest,
          current,
          unlockedIds,
          newUnlocks,
        ).state,
    );
    previousUnlockedIdsRef.current = unlockedIds;
  }, [runtimeManifest, unlockedIds]);

  useEffect(() => {
    if (
      selectedInventoryItemId &&
      !state.inventory.some((item) => item.id === selectedInventoryItemId)
    ) {
      setSelectedInventoryItemId(null);
    }
  }, [selectedInventoryItemId, state.inventory]);

  useEffect(() => {
    onRuntimeStateChange?.(state);

    if (!onPersistentStateChange) {
      return;
    }

    const snapshot = serializePersistentWorldState(state);
    const serializedSnapshot = JSON.stringify(snapshot);
    if (previousPersistentStateKeyRef.current === serializedSnapshot) {
      return;
    }
    previousPersistentStateKeyRef.current = serializedSnapshot;
    onPersistentStateChange(snapshot);
  }, [onPersistentStateChange, onRuntimeStateChange, state]);

  useEffect(() => {
    setAmbientBeatIndex(0);
    setAmbientSequenceDone(ambientLines.length === 0);
    setBanterIndex(null);
  }, [ambientLines.length, ambientLinesKey, manifest.id]);

  const getCharacterTargetForOffset = (nextOffset: WorldOffset) =>
    clampCharacterPosition(
      {
        x: viewportRef.current.width / 2 - nextOffset.x,
        y: viewportRef.current.height / 2 - nextOffset.y,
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
            x: current.x + dx * progress,
            y: current.y + dy * progress,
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

  const measureViewportOrigin = () => {
    requestAnimationFrame(() => {
      shellRef.current?.measureInWindow((pageX, pageY) => {
        viewportOriginRef.current = { x: pageX, y: pageY };
      });
    });
  };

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

  useEffect(
    () => () => {
      stopCharacterFollow();
    },
    [],
  );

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

  const visibleObjects = getVisibleObjects(
    runtimeManifest,
    state,
    unlockedIds,
  ).map((object) => materializeCompiledWorldObject(object));
  const renderedObjects = visibleObjects.filter(objectHasRenderableSurface);
  const activeAmbientLine = !ambientSequenceDone
    ? (ambientLines[ambientBeatIndex] ?? null)
    : null;
  const activeBanterLine =
    banterIndex === null ? null : (characterBanterLines[banterIndex] ?? null);
  const activeLine = state.lastLine ?? activeAmbientLine ?? activeBanterLine;
  const selectedInventoryLabel =
    state.inventory.find((item) => item.id === selectedInventoryItemId)
      ?.label ?? selectedInventoryItemId;
  const statusChips = [
    state.lastAnimation ? `Anim: ${state.lastAnimation.animationKey}` : null,
    state.lastAudioCue ? `Audio: ${state.lastAudioCue.cueKey}` : null,
    selectedInventoryItemId ? `Using: ${selectedInventoryItemId}` : null,
  ].filter((value): value is string => value !== null);

  const advanceAmbientDialogue = () => {
    if (state.lastLine || ambientSequenceDone) {
      return;
    }

    if (ambientBeatIndex < ambientLines.length - 1) {
      setAmbientBeatIndex((current) =>
        Math.min(current + 1, ambientLines.length - 1),
      );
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

    setBanterIndex((current) =>
      current === null ? 0 : (current + 1) % characterBanterLines.length,
    );
  };

  const commitInteractionResult = (nextState: WorldRuntimeState) => {
    setState(nextState);
    if (nextState.navigationTargetWorldId) {
      onNavigate?.(nextState.navigationTargetWorldId);
    }
  };

  const handleObjectTap = (objectId: string) => {
    const result = selectedInventoryItemId
      ? runItemUseInteraction(
          runtimeManifest,
          state,
          objectId,
          selectedInventoryItemId,
          unlockedIds,
        )
      : runTapInteraction(runtimeManifest, state, objectId, unlockedIds);

    if (selectedInventoryItemId) {
      setSelectedInventoryItemId((current) =>
        current && result.state.inventory.some((item) => item.id === current)
          ? current
          : null,
      );
    }

    commitInteractionResult(result.state);
  };

  const handleMiniGameComplete = (completion?: MiniGameCompletion) => {
    setState(
      (current) =>
        runMiniGameCompletedInteraction(runtimeManifest, current, unlockedIds, {
          miniGameId:
            completion?.miniGameId ??
            current.activeMiniGame?.miniGameId ??
            "mini_game",
        }).state,
    );
  };

  const handleViewportTap = (x: number, y: number) => {
    const worldX = x - offsetRef.current.x;
    const worldY = y - offsetRef.current.y;
    const characterDx = worldX - characterPositionRef.current.x;
    const characterDy = worldY - characterPositionRef.current.y;

    if (
      characterDx * characterDx + characterDy * characterDy <=
      characterRadiusPx * characterRadiusPx
    ) {
      handleCharacterTap();
      return;
    }

    if (selectedInventoryItemId) {
      setSelectedInventoryItemId(null);
      return;
    }

    advanceAmbientDialogue();
  };

  const handleAbsoluteWorldTap = (absoluteX: number, absoluteY: number) => {
    handleViewportTap(
      absoluteX - viewportOriginRef.current.x,
      absoluteY - viewportOriginRef.current.y,
    );
  };

  const updateDraggedObjectPosition = (
    object: WorldObject,
    nextPosition: { x: number; y: number },
  ) => {
    setState((current) => ({
      ...current,
      positions: {
        ...current.positions,
        [object.id]: nextPosition,
      },
    }));
  };

  const finishWorldPan = () => {
    panStartRef.current = offsetRef.current;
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
    measureViewportOrigin();
  };

  const worldSurfaceGesture = Gesture.Race(
    Gesture.Tap()
      .runOnJS(true)
      .maxDistance(12)
      .onEnd((event, success) => {
        if (!success) {
          return;
        }
        handleAbsoluteWorldTap(event.absoluteX, event.absoluteY);
      }),
    Gesture.Pan()
      .runOnJS(true)
      .minDistance(1)
      .onBegin(() => {
        panStartRef.current = offsetRef.current;
      })
      .onUpdate((event) => {
        setCameraOffset(
          clampOffset(
            {
              x: panStartRef.current.x + event.translationX,
              y: panStartRef.current.y + event.translationY,
            },
            viewportRef.current,
            worldBounds,
          ),
        );
      })
      .onEnd(() => {
        finishWorldPan();
      })
      .onFinalize(() => {
        finishWorldPan();
      }),
  );

  return (
    <View
      ref={shellRef}
      style={[styles.shell, immersive ? styles.shellImmersive : null]}
      onLayout={handleViewportLayout}
    >
      <GestureDetector gesture={worldSurfaceGesture}>
        <View style={styles.gestureSurface} />
      </GestureDetector>
      <View
        style={[
          styles.pointerEventsBoxNone,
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
            styles.pointerEventsNone,
            styles.sky,
            {
              backgroundColor: runtimeManifest.background.skyColor,
            },
          ]}
        />
        {renderedObjects.map((object) => {
          const position = getObjectPosition(object, state);
          const badges = getObjectBadges(object);
          const hint = getObjectHint(object);
          const draggable = getDraggableComponent(object);
          const interactive = objectIsInteractive(runtimeManifest, object);
          const appliesItemMode =
            selectedInventoryItemId !== null &&
            getApplicableRules(runtimeManifest, object.id).some(
              (rule) => rule.trigger.type === "item_used",
            );
          const isDragging = activeDraggedObjectId === object.id;

          if (!interactive) {
            return (
              <View
                key={object.id}
                style={[
                  getObjectStyle(
                    object,
                    position,
                    appliesItemMode ? selectedInventoryItemId : null,
                    isDragging,
                  ),
                  styles.pointerEventsNone,
                ]}
              >
                {renderObjectContents(object, badges, hint)}
              </View>
            );
          }

          const objectView = (
            <View
              style={getObjectStyle(
                object,
                position,
                appliesItemMode ? selectedInventoryItemId : null,
                isDragging,
              )}
            >
              {renderObjectContents(object, badges, hint)}
            </View>
          );

          const tapGesture = Gesture.Tap()
            .runOnJS(true)
            .maxDistance(12)
            .hitSlop(objectHitSlopPx)
            .onEnd((_event, success) => {
              if (!success) {
                return;
              }
              handleObjectTap(object.id);
            });

          const gesture = draggable
            ? Gesture.Race(
                tapGesture,
                Gesture.Pan()
                  .runOnJS(true)
                  .minDistance(1)
                  .hitSlop(objectHitSlopPx)
                  .onBegin(() => {
                    dragStartPositionRef.current[object.id] = getObjectPosition(
                      object,
                      state,
                    );
                    setActiveDraggedObjectId(object.id);
                  })
                  .onUpdate((event) => {
                    const dragStartPosition =
                      dragStartPositionRef.current[object.id] ?? position;
                    const nextPosition = clampObjectPosition(
                      object,
                      applyDragAxis(
                        dragStartPosition,
                        {
                          x: dragStartPosition.x + event.translationX,
                          y: dragStartPosition.y + event.translationY,
                        },
                        draggable.axis,
                      ),
                      worldBounds,
                    );
                    updateDraggedObjectPosition(object, nextPosition);
                  })
                  .onEnd((event) => {
                    const dragStartPosition =
                      dragStartPositionRef.current[object.id] ?? position;
                    const releasedPosition = clampObjectPosition(
                      object,
                      applyDragAxis(
                        dragStartPosition,
                        {
                          x: dragStartPosition.x + event.translationX,
                          y: dragStartPosition.y + event.translationY,
                        },
                        draggable.axis,
                      ),
                      worldBounds,
                    );
                    updateDraggedObjectPosition(
                      object,
                      snapDraggedObjectPosition(
                        runtimeManifest,
                        object,
                        releasedPosition,
                      ),
                    );
                    setActiveDraggedObjectId(null);
                  })
                  .onFinalize(() => {
                    delete dragStartPositionRef.current[object.id];
                    setActiveDraggedObjectId((current) =>
                      current === object.id ? null : current,
                    );
                  }),
              )
            : tapGesture;

          return (
            <GestureDetector key={object.id} gesture={gesture}>
              {objectView}
            </GestureDetector>
          );
        })}
        {activeLine ? (
          <View
            style={[
              styles.pointerEventsNone,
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
            styles.pointerEventsNone,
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

      <View style={[styles.hudLayer, styles.pointerEventsBoxNone]}>
        <View style={styles.topHud}>
          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>
                {manifest.scopeType === "child"
                  ? "Child world"
                  : "Shared world"}
              </Text>
            </View>
            {statusChips.map((chip) => (
              <View key={chip} style={styles.chip}>
                <Text style={styles.chipText}>{chip}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.bottomHud}>
          <View style={styles.inventoryPanel}>
            <Text style={styles.inventoryTitle}>Bag</Text>
            <View style={styles.inventoryRow}>
              {state.inventory.length === 0 ? (
                <Text style={styles.inventoryEmpty}>No items yet</Text>
              ) : (
                state.inventory.map((item) => {
                  const selected = item.id === selectedInventoryItemId;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() =>
                        setSelectedInventoryItemId((current) =>
                          current === item.id ? null : item.id,
                        )
                      }
                      style={[
                        styles.inventoryItem,
                        selected ? styles.inventoryItemSelected : null,
                      ]}
                    >
                      <Text style={styles.inventoryItemLabel}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </View>
            <Text style={styles.inventoryHelper}>
              {selectedInventoryLabel
                ? `Using ${selectedInventoryLabel}. Tap object.`
                : state.inventory.length > 0
                  ? "Pick item, tap object."
                  : "Items show up here."}
            </Text>
          </View>
        </View>
      </View>

      {state.activeMiniGame ? (
        <MiniGameHost
          descriptor={state.activeMiniGame}
          accentColor={runtimeManifest.background.accentColor}
          registry={miniGameRegistry}
          onClose={() => setState((current) => closeMiniGame(current))}
          onComplete={handleMiniGameComplete}
        />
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
            <Text
              style={[
                styles.mapNodeText,
                active ? styles.mapNodeTextActive : null,
              ]}
            >
              {node.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "relative",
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
  gestureSurface: {
    ...StyleSheet.absoluteFillObject,
  },
  world: {
    position: "relative",
  },
  hudLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    padding: spacing.md,
  },
  topHud: {
    alignItems: "flex-start",
  },
  bottomHud: {
    alignItems: "center",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    borderRadius: radii.pill,
    backgroundColor: "rgba(255,255,255,0.86)",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
  },
  inventoryPanel: {
    width: "auto",
    minWidth: 220,
    maxWidth: 320,
    alignSelf: "center",
    borderRadius: radii.lg,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: spacing.sm,
  },
  inventoryTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  inventoryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  inventoryItem: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inventoryItemSelected: {
    backgroundColor: colors.sun,
  },
  inventoryItemLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  inventoryEmpty: {
    color: colors.inkSoft,
    fontSize: 13,
    fontWeight: "600",
  },
  inventoryHelper: {
    color: colors.inkSoft,
    alignSelf: "center",
    textAlign: "center",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
    maxWidth: 220,
  },
  characterAnchor: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  characterBody: {
    width: characterSizePx,
    height: characterSizePx,
    borderRadius: characterRadiusPx,
    borderWidth: 4,
    backgroundColor: "rgba(255, 255, 255, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 10px 14px rgba(24, 49, 74, 0.2)",
    elevation: 8,
  },
  characterCore: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  objectBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  objectImage: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radii.md,
  },
  objectImageWash: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radii.md,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  objectChrome: {
    flex: 1,
    justifyContent: "space-between",
  },
  pointerEventsNone: {
    pointerEvents: "none",
  },
  pointerEventsBoxNone: {
    pointerEvents: "box-none",
  },
  objectBadge: {
    borderRadius: radii.pill,
    backgroundColor: "rgba(255,255,255,0.8)",
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  objectBadgeText: {
    color: colors.inkSoft,
    fontSize: 10,
    fontWeight: "700",
  },
  objectLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  objectHint: {
    color: colors.inkSoft,
    fontSize: 11,
    fontWeight: "600",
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
  miniGameOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 27, 41, 0.58)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  miniGameCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: radii.lg,
    backgroundColor: colors.paper,
    borderWidth: 3,
    padding: spacing.lg,
    gap: spacing.md,
  },
  miniGameEyebrow: {
    color: colors.inkSoft,
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  miniGameTitle: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "800",
  },
  miniGameCopy: {
    color: colors.inkSoft,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  miniGameGrid: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  miniGameStar: {
    flex: 1,
    minHeight: 92,
    borderRadius: radii.md,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff8d6",
  },
  miniGameStarDone: {
    backgroundColor: "#d6f8d6",
  },
  miniGameStarText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  miniGameProgress: {
    color: colors.inkSoft,
    fontSize: 13,
    fontWeight: "700",
  },
  miniGameActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  miniGameButton: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  miniGameButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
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

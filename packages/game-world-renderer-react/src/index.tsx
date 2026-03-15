import { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Platform,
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
  buildAssetDeliveryUrl,
  getWorldObjectCollisionBoundsAtPosition,
  getWorldObjectDraggableComponent,
  getWorldObjectFootprintBoundsAtPosition,
  getWorldObjectInteractionHint,
  getWorldObjectRenderTransform,
  worldObjectHasRenderableSurface,
  worldObjectSupportsItemUseInteraction,
  worldObjectSupportsTapInteraction,
  materializeCompiledWorldObject,
  type AssetManifestEntry,
  type CharacterDefinition,
  type CompiledWorldManifest,
  type MaterializedWorldManifest,
  type MaterializedWorldObject,
  type MapDefinition,
  type ParameterValue,
} from "@repo/game-world-schema";
import {
  applyConfigurableParameters,
  closeMiniGame,
  getLatestAnimationEffect,
  getLatestAudioEffect,
  getLatestLineEffect,
  getLatestNavigationEffect,
  getObjectRuntimePosition,
  getVisibleObjects,
  resetTransientWorldState,
  restoreWorldRuntimeState,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runMiniGameCompletedInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  serializePersistentWorldState,
  setObjectRuntimePosition,
  worldRuntimeStateMatchesManifest,
  type MiniGameCompletion,
  type WorldPersistentState,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import {
  createGroundedCharacterPose,
  getCharacterJumpPose,
  planCharacterJump,
  resolveCharacterJumpMotionConfig,
  resolveCharacterSettledTarget,
  type CharacterJumpMotionConfig,
  type CharacterPose,
  type CharacterRouteObstacle,
} from "./character-motion";
import { MiniGameHost, type MiniGameRegistry } from "./mini-games";
import {
  getObjectColor,
  getObjectImageUrl,
  getObjectLabel,
  objectUsesImageSprite,
  resolveAssetKeyUrl,
} from "./presentation";
export type { MiniGameComponentProps, MiniGameRegistry } from "./mini-games";
export type { CharacterJumpMotionConfig } from "./character-motion";

type GameWorldRendererProps = {
  manifest: CompiledWorldManifest;
  assets?: readonly AssetManifestEntry[];
  assetBaseUrl?: string | null;
  unlockedIds: string[];
  parameterValues?: Record<string, ParameterValue>;
  initialPersistentState?: Partial<WorldPersistentState> | null;
  onNavigate?: (worldId: string) => void;
  onRuntimeStateChange?: (state: WorldRuntimeState) => void;
  onPersistentStateChange?: (state: WorldPersistentState) => void;
  miniGameRegistry?: MiniGameRegistry;
  immersive?: boolean;
  ambientLines?: string[];
  ambientSequenceKey?: string | null;
  ambientSequencePending?: boolean;
  characterMotion?: CharacterJumpMotionConfig;
  characterDefinition?: CharacterDefinition | null;
  onCharacterTap?: () => void;
  onObjectTap?: (payload: { objectId: string; prefabId: string }) => void;
  onAmbientSequenceDone?: () => void;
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

type ScheduledFrame =
  | { kind: "animation"; handle: number }
  | { kind: "timeout"; handle: ReturnType<typeof setTimeout> };

type RuntimeManifest = CompiledWorldManifest | MaterializedWorldManifest;
type WorldObject = MaterializedWorldObject;
type ObjectTransformEntry =
  | { scaleX: number }
  | { scaleY: number }
  | { rotate: string };
type BackgroundTextureTile = {
  key: string;
  left: number;
  top: number;
};

const characterSizePx = 78;
const characterRadiusPx = characterSizePx / 2;
const objectHitSlopPx = 24;
const defaultDragSnapDistancePx = 96;
const defaultTextureTileSizePx = 128;
const minTextureTileSizePx = 24;
const maxTextureTileSizePx = 1024;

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

function getCharacterAssetUrl(
  assetKey: string | null,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  if (!assetKey || !assetBaseUrl) {
    return null;
  }
  const storageKey = assetLookup.get(assetKey)?.storageKey ?? null;
  return storageKey ? buildAssetDeliveryUrl(assetBaseUrl, storageKey) : null;
}

function getCharacterBubbleColors(
  tone: CharacterDefinition["ui"]["speechBubbleTone"] | undefined,
) {
  switch (tone) {
    case "calm":
      return {
        backgroundColor: "#EFF8F0",
        borderColor: "#B8D9BC",
      };
    case "cozy":
      return {
        backgroundColor: "#FFF4E3",
        borderColor: "#E7C89F",
      };
    case "sunny":
    default:
      return {
        backgroundColor: "#FFF8D8",
        borderColor: "#E9D27C",
      };
  }
}

function normalizeTextureScale(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function clampTextureTileSize(value: number) {
  return Math.max(minTextureTileSizePx, Math.min(maxTextureTileSizePx, value));
}

function BackgroundTextureLayer({
  textureUrl,
  textureScale,
  worldWidth,
  worldHeight,
}: {
  textureUrl: string;
  textureScale: number;
  worldWidth: number;
  worldHeight: number;
}) {
  const normalizedScale = normalizeTextureScale(textureScale);
  const [textureSize, setTextureSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") {
      return;
    }

    let cancelled = false;
    Image.getSize(
      textureUrl,
      (width, height) => {
        if (!cancelled) {
          setTextureSize({ width, height });
        }
      },
      () => {
        if (!cancelled) {
          setTextureSize(null);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [textureUrl]);

  const tileWidth = clampTextureTileSize(
    (textureSize?.width ?? defaultTextureTileSizePx) * normalizedScale,
  );
  const tileHeight = clampTextureTileSize(
    (textureSize?.height ?? defaultTextureTileSizePx) * normalizedScale,
  );
  const columnCount = Math.max(1, Math.ceil(worldWidth / tileWidth) + 1);
  const rowCount = Math.max(1, Math.ceil(worldHeight / tileHeight) + 1);
  const tiles = useMemo<BackgroundTextureTile[]>(
    () =>
      Array.from({ length: columnCount * rowCount }, (_, index) => {
        const column = index % columnCount;
        const row = Math.floor(index / columnCount);
        return {
          key: `${column}-${row}`,
          left: column * tileWidth,
          top: row * tileHeight,
        };
      }),
    [columnCount, rowCount, tileHeight, tileWidth],
  );

  if (Platform.OS === "web") {
    return (
      <View
        style={[
          styles.pointerEventsNone,
          styles.backgroundTextureLayer,
          {
            width: worldWidth / normalizedScale,
            height: worldHeight / normalizedScale,
            transform: [{ scale: normalizedScale }],
            backgroundImage: `url("${textureUrl}")`,
            backgroundPosition: "left top",
            backgroundRepeat: "repeat",
          } as ViewStyle,
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.pointerEventsNone,
        styles.backgroundTextureLayer,
        { width: worldWidth, height: worldHeight },
      ]}
    >
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: textureUrl }}
          style={[
            styles.backgroundTextureTile,
            {
              left: tile.left,
              top: tile.top,
              width: tileWidth,
              height: tileHeight,
            },
          ]}
          resizeMode="stretch"
        />
      ))}
    </View>
  );
}

function scheduleFrame(callback: () => void): ScheduledFrame {
  if (typeof globalThis.requestAnimationFrame === "function") {
    return {
      kind: "animation",
      handle: globalThis.requestAnimationFrame(() => callback()),
    };
  }

  return {
    kind: "timeout",
    handle: setTimeout(callback, 16),
  };
}

function cancelScheduledFrame(frame: ScheduledFrame | null) {
  if (!frame) {
    return;
  }

  if (
    frame.kind === "animation" &&
    typeof globalThis.cancelAnimationFrame === "function"
  ) {
    globalThis.cancelAnimationFrame(frame.handle);
    return;
  }

  clearTimeout(frame.handle);
}

function buildInitialWorldState(
  manifest: RuntimeManifest,
  unlockedIds: string[],
  persistedState?: Partial<WorldPersistentState> | null,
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
  return getObjectRuntimePosition(state, object.id);
}

function getDraggableComponent(object: WorldObject) {
  return getWorldObjectDraggableComponent(object);
}

function getMovementPathPoints(manifest: RuntimeManifest, object: WorldObject) {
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
  const footprintAtOrigin = getWorldObjectFootprintBoundsAtPosition(object, {
    x: 0,
    y: 0,
  });
  const minX = -footprintAtOrigin.left;
  const maxX = world.width - footprintAtOrigin.right;
  const minY = -footprintAtOrigin.top;
  const maxY = world.height - footprintAtOrigin.bottom;

  return {
    x: minX > maxX ? minX : Math.max(minX, Math.min(maxX, position.x)),
    y: minY > maxY ? minY : Math.max(minY, Math.min(maxY, position.y)),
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

function objectIsInteractive(object: WorldObject) {
  return (
    worldObjectSupportsTapInteraction(object) ||
    worldObjectSupportsItemUseInteraction(object)
  );
}

function objectHasRenderableSurface(object: WorldObject) {
  return worldObjectHasRenderableSurface(object);
}

function getObjectVisualTransform(object: WorldObject) {
  const renderTransform = getWorldObjectRenderTransform(object);
  const transform: ObjectTransformEntry[] = [];
  if (renderTransform.scaleX < 0) {
    transform.push({ scaleX: -1 });
  }
  if (renderTransform.scaleY < 0) {
    transform.push({ scaleY: -1 });
  }
  if (Math.abs(renderTransform.rotationDeg) > 0.0001) {
    transform.push({ rotate: `${renderTransform.rotationDeg}deg` });
  }

  return transform.length > 0
    ? (transform as NonNullable<ViewStyle["transform"]>)
    : null;
}

function getObjectContentTransform(object: WorldObject) {
  const renderTransform = getWorldObjectRenderTransform(object);
  const transform: ObjectTransformEntry[] = [];
  if (renderTransform.scaleX < 0) {
    transform.push({ scaleX: -1 });
  }
  if (renderTransform.scaleY < 0) {
    transform.push({ scaleY: -1 });
  }

  return transform.length > 0
    ? (transform as NonNullable<ViewStyle["transform"]>)
    : null;
}

function getObjectStyle(
  object: WorldObject,
  position: { x: number; y: number },
  selectedInventoryItemId: string | null,
  dragging = false,
): ViewStyle {
  const usesImageSurface = objectUsesImageSprite(object);
  const isRiveActor = object.components.some(
    (component) => component.type === "rive_actor",
  );
  const isMovementObject = object.components.some(
    (component) => component.type === "movement_path",
  );
  const isItemTarget = worldObjectSupportsItemUseInteraction(object);
  const isDraggable = getDraggableComponent(object) !== null;
  const visualTransform = getObjectVisualTransform(object);

  return {
    position: "absolute",
    left: position.x,
    top: position.y,
    width: object.width,
    height: object.height,
    overflow: "hidden",
    backgroundColor: getObjectColor(object),
    opacity: isRiveActor ? 0.92 : 1,
    zIndex: dragging ? 20 : 1,
    ...(visualTransform ? { transform: visualTransform } : {}),
    ...(usesImageSurface
      ? {}
      : {
          borderRadius: radii.md,
          borderWidth: selectedInventoryItemId ? 3 : 2,
          borderColor:
            dragging || selectedInventoryItemId
              ? colors.sun
              : colors.paperStrong,
          padding: spacing.sm,
          justifyContent: "space-between",
          boxShadow: dragging
            ? "0px 8px 16px rgba(24, 49, 74, 0.24)"
            : "0px 8px 12px rgba(24, 49, 74, 0.18)",
          elevation: dragging ? 8 : 5,
          borderStyle:
            isMovementObject || isItemTarget || isDraggable
              ? "dashed"
              : "solid",
        }),
  };
}

function getObjectHint(object: WorldObject) {
  return getWorldObjectInteractionHint(object);
}

function renderObjectContents(
  object: WorldObject,
  hint: string | null,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  const imageUrl = getObjectImageUrl(object, assetLookup, assetBaseUrl);
  const usesImageSurface = objectUsesImageSprite(object);
  const contentTransform = getObjectContentTransform(object);

  if (usesImageSurface) {
    return imageUrl ? (
      <Image
        source={{ uri: imageUrl }}
        style={styles.objectImage}
        resizeMode="cover"
      />
    ) : null;
  }

  return (
    <>
      <View
        style={[
          styles.objectChrome,
          contentTransform ? { transform: contentTransform } : null,
        ]}
      >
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
  assets = [],
  assetBaseUrl = null,
  unlockedIds,
  parameterValues = {},
  initialPersistentState = null,
  onNavigate,
  onRuntimeStateChange,
  onPersistentStateChange,
  miniGameRegistry,
  immersive = false,
  ambientLines = [],
  ambientSequenceKey = null,
  ambientSequencePending = false,
  characterMotion,
  characterDefinition = null,
  onCharacterTap,
  onObjectTap,
  onAmbientSequenceDone,
}: GameWorldRendererProps) {
  const parameterValuesKey = serializeParameterValues(parameterValues);
  const ambientLinesKey = JSON.stringify(ambientLines);
  const ambientSequenceIdentity = ambientSequenceKey ?? ambientLinesKey;
  const worldSessionKey = getWorldSessionKey(manifest, parameterValuesKey);
  const characterMotionConfig =
    resolveCharacterJumpMotionConfig(characterMotion);
  const assetLookup = useMemo(
    () => new Map(assets.map((asset) => [asset.assetKey, asset])),
    [assets],
  );
  const runtimeManifest = useMemo(
    () => applyConfigurableParameters(manifest, parameterValues),
    [manifest, parameterValuesKey],
  );
  const characterAssetUrl = useMemo(
    () =>
      getCharacterAssetUrl(
        characterDefinition?.visuals.worldAssetKey ?? null,
        assetLookup,
        assetBaseUrl,
      ),
    [assetBaseUrl, assetLookup, characterDefinition],
  );
  const backgroundTextureUrl = useMemo(
    () =>
      resolveAssetKeyUrl(
        runtimeManifest.background.textureAssetKey,
        assetLookup,
        assetBaseUrl,
      ),
    [assetBaseUrl, assetLookup, runtimeManifest.background.textureAssetKey],
  );
  const characterBubbleColors = useMemo(
    () => getCharacterBubbleColors(characterDefinition?.ui.speechBubbleTone),
    [characterDefinition],
  );
  const characterAccentColor =
    characterDefinition?.visuals.accentColor ??
    runtimeManifest.background.accentColor ??
    "#F0BA62";
  const characterCoreColor =
    characterDefinition?.visuals.coreColor ??
    runtimeManifest.background.accentColor;
  const initialCharacterPosition = clampCharacterPosition(
    {
      x: runtimeManifest.width / 2,
      y: runtimeManifest.height / 2,
    },
    {
      width: runtimeManifest.width,
      height: runtimeManifest.height,
    },
  );
  const [state, setState] = useState(() =>
    buildInitialWorldState(
      runtimeManifest,
      unlockedIds,
      initialPersistentState,
    ),
  );
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const [characterPose, setCharacterPose] = useState<CharacterPose>(() =>
    createGroundedCharacterPose(initialCharacterPosition),
  );
  const [ambientBeatIndex, setAmbientBeatIndex] = useState(0);
  const [ambientSequenceDone, setAmbientSequenceDone] = useState(
    ambientLines.length === 0,
  );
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
  const characterBubbleLayoutRef = useRef<{
    width: number;
    height: number;
  } | null>(null);
  const characterGroundPositionRef = useRef<CharacterPosition>(
    initialCharacterPosition,
  );
  const characterPoseRef = useRef<CharacterPose>(
    createGroundedCharacterPose(initialCharacterPosition),
  );
  const characterTargetRef = useRef<CharacterPosition>(
    initialCharacterPosition,
  );
  const pendingCameraOffsetRef = useRef<WorldOffset | null>(null);
  const cameraOffsetFrameRef = useRef<ScheduledFrame | null>(null);
  const activeCharacterJumpRef = useRef<{
    startTimeMs: number;
    spec: NonNullable<ReturnType<typeof planCharacterJump>>;
  } | null>(null);
  const characterFollowTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const characterFollowFrameRef = useRef<ScheduledFrame | null>(null);
  const lastNavigationTokenRef = useRef<number | null>(null);
  const previousAmbientDoneRef = useRef(ambientLines.length === 0);

  const needsStateReset =
    worldSessionKeyRef.current !== worldSessionKey ||
    !worldRuntimeStateMatchesManifest(runtimeManifest, state);
  const effectiveState = needsStateReset
    ? buildInitialWorldState(
        runtimeManifest,
        unlockedIds,
        initialPersistentState,
      )
    : state;

  const worldBounds = {
    width: runtimeManifest.width,
    height: runtimeManifest.height,
  };
  const characterRouteBounds = {
    minX: characterRadiusPx,
    maxX: runtimeManifest.width - characterRadiusPx,
    minY: characterRadiusPx,
    maxY: runtimeManifest.height - characterRadiusPx,
  };

  useEffect(() => {
    if (!needsStateReset) {
      return;
    }

    worldSessionKeyRef.current = worldSessionKey;
    setState(effectiveState);
    previousUnlockedIdsRef.current = unlockedIds;
    previousPersistentStateKeyRef.current = null;
    lastNavigationTokenRef.current = null;
    setSelectedInventoryItemId(null);
    setActiveDraggedObjectId(null);
    dragStartPositionRef.current = {};
  }, [effectiveState, needsStateReset, unlockedIds, worldSessionKey]);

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
      !effectiveState.inventory.some(
        (item) => item.id === selectedInventoryItemId,
      )
    ) {
      setSelectedInventoryItemId(null);
    }
  }, [effectiveState.inventory, selectedInventoryItemId]);

  useEffect(() => {
    onRuntimeStateChange?.(effectiveState);

    if (!onPersistentStateChange) {
      return;
    }

    const snapshot = serializePersistentWorldState(effectiveState);
    const serializedSnapshot = JSON.stringify(snapshot);
    if (previousPersistentStateKeyRef.current === serializedSnapshot) {
      return;
    }
    previousPersistentStateKeyRef.current = serializedSnapshot;
    onPersistentStateChange(snapshot);
  }, [effectiveState, onPersistentStateChange, onRuntimeStateChange]);

  useEffect(() => {
    setAmbientBeatIndex(0);
    setAmbientSequenceDone(ambientLines.length === 0);
  }, [ambientLines.length, ambientSequenceIdentity, manifest.id]);

  useEffect(() => {
    if (ambientLines.length === 0) {
      setAmbientSequenceDone(true);
      return;
    }
    setAmbientBeatIndex((current) =>
      Math.min(current, ambientLines.length - 1),
    );
    if (ambientSequenceDone) {
      setAmbientSequenceDone(false);
    }
  }, [ambientLines.length, ambientSequenceDone]);

  useEffect(() => {
    if (
      !previousAmbientDoneRef.current &&
      ambientSequenceDone &&
      ambientLines.length > 0
    ) {
      onAmbientSequenceDone?.();
    }
    previousAmbientDoneRef.current = ambientSequenceDone;
  }, [ambientLines.length, ambientSequenceDone, onAmbientSequenceDone]);

  const getCharacterTargetForOffset = (nextOffset: WorldOffset) =>
    clampCharacterPosition(
      {
        x: viewportRef.current.width / 2 - nextOffset.x,
        y: viewportRef.current.height / 2 - nextOffset.y,
      },
      worldBounds,
    );

  const applyCharacterPose = (nextPose: CharacterPose) => {
    characterPoseRef.current = nextPose;
    setCharacterPose(nextPose);
  };

  const commitCameraOffset = (nextOffset: WorldOffset) => {
    setOffset((current) =>
      current.x === nextOffset.x && current.y === nextOffset.y
        ? current
        : nextOffset,
    );
  };

  const clearPendingCameraOffset = () => {
    pendingCameraOffsetRef.current = null;
    cancelScheduledFrame(cameraOffsetFrameRef.current);
    cameraOffsetFrameRef.current = null;
  };

  const flushPendingCameraOffset = () => {
    cameraOffsetFrameRef.current = null;
    const nextOffset = pendingCameraOffsetRef.current;
    if (!nextOffset) {
      return;
    }

    pendingCameraOffsetRef.current = null;
    commitCameraOffset(nextOffset);
  };

  const applyImmediateCameraOffset = (
    nextOffset: WorldOffset,
    nextTarget = getCharacterTargetForOffset(nextOffset),
  ) => {
    clearPendingCameraOffset();
    offsetRef.current = nextOffset;
    characterTargetRef.current = nextTarget;
    commitCameraOffset(nextOffset);
    if (viewportRef.current.width > 0 && viewportRef.current.height > 0) {
      ensureCharacterFollow(characterMotionConfig.followDelayMs);
    }
  };

  const stopCharacterFollow = () => {
    if (characterFollowTimeoutRef.current) {
      clearTimeout(characterFollowTimeoutRef.current);
      characterFollowTimeoutRef.current = null;
    }
    cancelScheduledFrame(characterFollowFrameRef.current);
    characterFollowFrameRef.current = null;
    activeCharacterJumpRef.current = null;
  };

  const startNextCharacterJump = () => {
    const start = clampCharacterPosition(
      characterGroundPositionRef.current,
      worldBounds,
    );
    const desiredTarget = clampCharacterPosition(
      characterTargetRef.current,
      worldBounds,
    );
    const settledTarget = resolveCharacterSettledTarget(
      desiredTarget,
      characterRouteBounds,
      characterRouteObstacles,
      characterMotionConfig,
    );
    const nextJump = planCharacterJump(
      start,
      settledTarget,
      characterMotionConfig,
      {
        worldBounds: characterRouteBounds,
        obstacles: characterRouteObstacles,
      },
    );

    if (!nextJump) {
      characterGroundPositionRef.current = start;
      applyCharacterPose(createGroundedCharacterPose(start));
      return;
    }

    activeCharacterJumpRef.current = {
      startTimeMs: Date.now(),
      spec: nextJump,
    };

    const tick = () => {
      const activeJump = activeCharacterJumpRef.current;
      if (!activeJump) {
        characterFollowFrameRef.current = null;
        return;
      }

      const elapsedMs = Date.now() - activeJump.startTimeMs;
      const nextPose = getCharacterJumpPose(
        activeJump.spec,
        elapsedMs,
        characterMotionConfig,
      );
      applyCharacterPose(nextPose);

      if (elapsedMs < activeJump.spec.durationMs) {
        characterFollowFrameRef.current = scheduleFrame(tick);
        return;
      }

      const settledPosition = clampCharacterPosition(
        activeJump.spec.end,
        worldBounds,
      );
      activeCharacterJumpRef.current = null;
      characterFollowFrameRef.current = null;
      characterGroundPositionRef.current = settledPosition;
      applyCharacterPose(createGroundedCharacterPose(settledPosition));

      const latestTarget = clampCharacterPosition(
        characterTargetRef.current,
        worldBounds,
      );
      const latestSettledTarget = resolveCharacterSettledTarget(
        latestTarget,
        characterRouteBounds,
        characterRouteObstacles,
        characterMotionConfig,
      );
      const remainingDistance = Math.hypot(
        latestSettledTarget.x - settledPosition.x,
        latestSettledTarget.y - settledPosition.y,
      );
      if (remainingDistance > characterMotionConfig.settleDistancePx) {
        characterFollowTimeoutRef.current = setTimeout(() => {
          characterFollowTimeoutRef.current = null;
          startNextCharacterJump();
        }, characterMotionConfig.betweenJumpDelayMs);
      }
    };

    characterFollowFrameRef.current = scheduleFrame(tick);
  };

  const ensureCharacterFollow = (delayMs: number) => {
    if (
      characterFollowTimeoutRef.current ||
      characterFollowFrameRef.current ||
      activeCharacterJumpRef.current
    ) {
      return;
    }

    characterFollowTimeoutRef.current = setTimeout(() => {
      characterFollowTimeoutRef.current = null;
      startNextCharacterJump();
    }, delayMs);
  };

  const setCameraOffset = (nextOffset: WorldOffset) => {
    offsetRef.current = nextOffset;
    characterTargetRef.current = getCharacterTargetForOffset(nextOffset);
    if (viewportRef.current.width > 0 && viewportRef.current.height > 0) {
      ensureCharacterFollow(characterMotionConfig.followDelayMs);
    }

    pendingCameraOffsetRef.current = nextOffset;
    if (cameraOffsetFrameRef.current) {
      return;
    }

    cameraOffsetFrameRef.current = scheduleFrame(flushPendingCameraOffset);
  };

  const measureViewportOrigin = () => {
    scheduleFrame(() => {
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
    characterGroundPositionRef.current = nextCharacterPosition;
    characterTargetRef.current = nextCharacterPosition;
    applyCharacterPose(createGroundedCharacterPose(nextCharacterPosition));
    stopCharacterFollow();
  }, [manifest.id, runtimeManifest.height, runtimeManifest.width]);

  useEffect(
    () => () => {
      clearPendingCameraOffset();
      stopCharacterFollow();
    },
    [],
  );

  useEffect(() => {
    cameraInitializedRef.current = false;
    const nextViewport = viewportRef.current;
    if (nextViewport.width === 0 || nextViewport.height === 0) {
      applyImmediateCameraOffset(
        { x: 0, y: 0 },
        clampCharacterPosition(
          {
            x: runtimeManifest.width / 2,
            y: runtimeManifest.height / 2,
          },
          worldBounds,
        ),
      );
      panStartRef.current = { x: 0, y: 0 };
      return;
    }

    const nextOffset = getInitialOffset(nextViewport, {
      width: runtimeManifest.width,
      height: runtimeManifest.height,
    });
    cameraInitializedRef.current = true;
    applyImmediateCameraOffset(nextOffset);
    panStartRef.current = nextOffset;
  }, [
    characterMotionConfig.followDelayMs,
    manifest.id,
    runtimeManifest.height,
    runtimeManifest.width,
  ]);

  const visibleObjects = getVisibleObjects(
    runtimeManifest,
    effectiveState,
    unlockedIds,
  ).map((object) => materializeCompiledWorldObject(object));
  const characterRouteObstacles: CharacterRouteObstacle[] = visibleObjects
    .map((object) =>
      getWorldObjectCollisionBoundsAtPosition(
        object,
        getObjectPosition(object, effectiveState),
      ),
    )
    .filter(
      (obstacle): obstacle is CharacterRouteObstacle => obstacle !== null,
    );
  const renderedObjects = visibleObjects.filter(objectHasRenderableSurface);
  const latestLineEffect = getLatestLineEffect(effectiveState);
  const latestAnimationEffect = getLatestAnimationEffect(effectiveState);
  const latestAudioEffect = getLatestAudioEffect(effectiveState);
  const latestNavigationEffect = getLatestNavigationEffect(effectiveState);
  const activeAmbientLine = !ambientSequenceDone
    ? (ambientLines[ambientBeatIndex] ?? null)
    : null;
  const activeLine = latestLineEffect?.text ?? activeAmbientLine;
  const statusChips = [
    latestAnimationEffect
      ? `Anim: ${latestAnimationEffect.animationKey}`
      : null,
    latestAudioEffect ? `Audio: ${latestAudioEffect.cueKey}` : null,
    selectedInventoryItemId ? `Using: ${selectedInventoryItemId}` : null,
  ].filter((value): value is string => value !== null);

  const advanceSpeechBubble = () => {
    if (latestLineEffect) {
      setState((current) => resetTransientWorldState(current));
      return true;
    }

    if (ambientSequenceDone) {
      return false;
    }

    if (ambientBeatIndex < ambientLines.length - 1) {
      setAmbientBeatIndex((current) =>
        Math.min(current + 1, ambientLines.length - 1),
      );
      return true;
    }

    if (ambientSequencePending) {
      return true;
    }

    setAmbientSequenceDone(true);
    return true;
  };

  const handleCharacterTap = () => {
    if (advanceSpeechBubble()) {
      return;
    }

    onCharacterTap?.();
  };

  const commitInteractionResult = (nextState: WorldRuntimeState) => {
    setState(nextState);
  };

  useEffect(() => {
    if (!latestNavigationEffect) {
      return;
    }
    if (latestNavigationEffect.token === lastNavigationTokenRef.current) {
      return;
    }

    lastNavigationTokenRef.current = latestNavigationEffect.token;
    onNavigate?.(latestNavigationEffect.targetWorldId);
  }, [latestNavigationEffect, onNavigate]);

  const handleObjectTap = (object: WorldObject) => {
    const result = selectedInventoryItemId
      ? runItemUseInteraction(
          runtimeManifest,
          effectiveState,
          object.id,
          selectedInventoryItemId,
          unlockedIds,
        )
      : runTapInteraction(
          runtimeManifest,
          effectiveState,
          object.id,
          unlockedIds,
        );

    if (selectedInventoryItemId) {
      setSelectedInventoryItemId((current) =>
        current && result.state.inventory.some((item) => item.id === current)
          ? current
          : null,
      );
    }

    commitInteractionResult(result.state);
    onObjectTap?.({
      objectId: object.id,
      prefabId: object.prefabId,
    });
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
    const visibleCharacterX =
      offsetRef.current.x + characterPoseRef.current.position.x;
    const visibleCharacterY =
      offsetRef.current.y +
      characterPoseRef.current.position.y -
      characterPoseRef.current.liftPx;
    const bubbleLayout = characterBubbleLayoutRef.current;

    if (activeLine && bubbleLayout) {
      const bubbleLeft = visibleCharacterX - 120;
      const bubbleTop = visibleCharacterY - characterRadiusPx - 82;
      const bubbleRight = bubbleLeft + bubbleLayout.width;
      const bubbleBottom = bubbleTop + bubbleLayout.height;

      if (
        x >= bubbleLeft &&
        x <= bubbleRight &&
        y >= bubbleTop &&
        y <= bubbleBottom
      ) {
        handleCharacterTap();
        return;
      }
    }

    const worldX = x - offsetRef.current.x;
    const worldY = y - offsetRef.current.y;
    const characterDx = worldX - characterPoseRef.current.position.x;
    const characterDy =
      worldY -
      (characterPoseRef.current.position.y - characterPoseRef.current.liftPx);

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

    advanceSpeechBubble();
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
    setState((current) => {
      const nextState = {
        ...current,
        objects: {
          ...current.objects,
          [object.id]: {
            ...current.objects[object.id],
          },
        },
      };
      setObjectRuntimePosition(nextState, object.id, nextPosition);
      return nextState;
    });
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
    applyImmediateCameraOffset(nextOffset);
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
  const characterVisualPosition = {
    x: characterPose.position.x,
    y: characterPose.position.y - characterPose.liftPx,
  };
  const characterScreenPosition = {
    x: offset.x + characterVisualPosition.x,
    y: offset.y + characterVisualPosition.y,
  };
  const characterAnchorPosition = {
    x: offset.x + characterPose.position.x - characterRadiusPx,
    y: offset.y + characterPose.position.y - characterRadiusPx,
  };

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
            backgroundColor: runtimeManifest.background.color,
            transform: [{ translateX: offset.x }, { translateY: offset.y }],
          },
        ]}
      >
        {backgroundTextureUrl ? (
          <BackgroundTextureLayer
            textureUrl={backgroundTextureUrl}
            textureScale={runtimeManifest.background.textureScale}
            worldWidth={runtimeManifest.width}
            worldHeight={runtimeManifest.height}
          />
        ) : null}
        {renderedObjects.map((object) => {
          const position = getObjectPosition(object, effectiveState);
          const hint = getObjectHint(object);
          const draggable = getDraggableComponent(object);
          const interactive = objectIsInteractive(object);
          const appliesItemMode =
            selectedInventoryItemId !== null &&
            worldObjectSupportsItemUseInteraction(object);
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
                {renderObjectContents(object, hint, assetLookup, assetBaseUrl)}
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
              {renderObjectContents(object, hint, assetLookup, assetBaseUrl)}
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
              handleObjectTap(object);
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
                      effectiveState,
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
      </View>

      <View style={[styles.hudLayer, styles.pointerEventsBoxNone]}>
        <View style={styles.topHud}>
          {statusChips.length > 0 ? (
            <View style={styles.chipRow}>
              {statusChips.map((chip) => (
                <View key={chip} style={styles.chip}>
                  <Text style={styles.chipText}>{chip}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {effectiveState.inventory.length > 0 ? (
          <View style={styles.bottomHud}>
            <View style={styles.inventoryPanel}>
              <Text style={styles.inventoryTitle}>Bag</Text>
              <View style={styles.inventoryRow}>
                {effectiveState.inventory.map((item) => {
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
                })}
              </View>
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.characterLayer, styles.pointerEventsNone]}>
        {activeLine ? (
          <View
            onLayout={(event) => {
              characterBubbleLayoutRef.current = {
                width: event.nativeEvent.layout.width,
                height: event.nativeEvent.layout.height,
              };
            }}
            style={[
              styles.characterBubble,
              characterBubbleColors,
              {
                left: characterScreenPosition.x,
                top: characterScreenPosition.y - characterRadiusPx - 82,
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
              left: characterAnchorPosition.x,
              top: characterAnchorPosition.y,
              transform: [
                { translateY: -characterPose.liftPx },
                { rotate: `${characterPose.rotationDeg}deg` },
                { scaleX: characterPose.scaleX },
                { scaleY: characterPose.scaleY },
              ],
            },
          ]}
        >
          {characterAssetUrl ? (
            <Image
              source={{ uri: characterAssetUrl }}
              style={styles.characterImage}
              resizeMode="contain"
            />
          ) : (
            <View
              style={[
                styles.characterBody,
                {
                  borderColor: characterAccentColor,
                  backgroundColor: characterCoreColor,
                },
              ]}
            >
              <View
                style={[
                  styles.characterCore,
                  { backgroundColor: characterAccentColor },
                ]}
              />
            </View>
          )}
        </View>
      </View>

      {effectiveState.activeMiniGame ? (
        <MiniGameHost
          descriptor={effectiveState.activeMiniGame}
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
  gestureSurface: {
    ...StyleSheet.absoluteFillObject,
  },
  world: {
    position: "relative",
  },
  backgroundTextureLayer: {
    position: "absolute",
    left: 0,
    top: 0,
    overflow: "hidden",
  },
  backgroundTextureTile: {
    position: "absolute",
  },
  hudLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    padding: spacing.md,
  },
  characterLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 30,
    elevation: 30,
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
    zIndex: 2,
    elevation: 2,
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
  characterImage: {
    width: characterSizePx,
    height: characterSizePx,
  },
  characterCore: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  objectImage: {
    ...StyleSheet.absoluteFillObject,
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
    zIndex: 1,
    elevation: 1,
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

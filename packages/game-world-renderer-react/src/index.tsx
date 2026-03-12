import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";

import { colors, radii, spacing } from "@repo/design-tokens";
import type { CompiledWorldManifest, MapDefinition } from "@repo/game-world-schema";
import {
  applyConfigurableSlots,
  closeMiniGame,
  createInitialWorldState,
  getApplicableRules,
  getVisibleObjects,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  type ActiveMiniGame,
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

function buildInitialWorldState(
  manifest: CompiledWorldManifest,
  unlockedIds: string[],
): WorldRuntimeState {
  const initialState = createInitialWorldState(manifest);
  const afterEnter = runEnterWorldInteraction(manifest, initialState, unlockedIds);
  return runUnlockGrantedInteraction(manifest, afterEnter.state, unlockedIds).state;
}

function getObjectStyle(
  object: CompiledWorldManifest["objects"][number],
  state: WorldRuntimeState,
  selectedInventoryItemId: string | null,
): ViewStyle {
  const position = state.positions[object.id] ?? { x: object.x, y: object.y };
  const isLit = Object.values(state.states).includes("lit");
  const isRiveActor = object.components.some((component) => component.type === "rive_actor");
  const isMovementObject = object.components.some((component) => component.type === "movement_path");
  const isItemGate = object.components.some((component) => component.type === "game_world_item_gate");

  return {
    position: "absolute",
    left: position.x,
    top: position.y,
    width: object.width,
    height: object.height,
    borderRadius: radii.md,
    backgroundColor: getObjectColor(object),
    borderWidth: selectedInventoryItemId ? 3 : 2,
    borderColor: selectedInventoryItemId
      ? colors.sun
      : isLit
        ? colors.sun
        : colors.paperStrong,
    padding: spacing.sm,
    justifyContent: "space-between",
    shadowColor: "#18314a",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
    opacity: isRiveActor ? 0.92 : 1,
    borderStyle: isMovementObject || isItemGate ? "dashed" : "solid",
  };
}

function getObjectHint(object: CompiledWorldManifest["objects"][number]) {
  const hotspot = object.components.find((component) => component.type === "interaction_hotspot");
  if (hotspot?.type === "interaction_hotspot") {
    return hotspot.label;
  }

  const gate = object.components.find((component) => component.type === "game_world_item_gate");
  if (gate?.type === "game_world_item_gate") {
    return `Needs ${gate.requiredItemId}`;
  }

  const navigation = object.components.find((component) => component.type === "navigation_link");
  if (navigation?.type === "navigation_link") {
    return navigation.label;
  }

  const audioCue = object.components.find((component) => component.type === "audio_cue");
  if (audioCue?.type === "audio_cue") {
    return audioCue.label;
  }

  return null;
}

function getObjectBadges(object: CompiledWorldManifest["objects"][number]) {
  return object.components.flatMap((component) => {
    switch (component.type) {
      case "rive_actor":
        return ["Rive"];
      case "movement_path":
        return ["Path"];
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

function MiniGameOverlay({
  activeMiniGame,
  accentColor,
  onClose,
  onComplete,
}: {
  activeMiniGame: ActiveMiniGame;
  accentColor: string;
  onClose: () => void;
  onComplete: () => void;
}) {
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const starIds = useMemo(() => ["star-1", "star-2", "star-3"], []);
  const complete = collectedIds.length === starIds.length;

  useEffect(() => {
    setCollectedIds([]);
  }, [activeMiniGame.miniGameId]);

  return (
    <View style={styles.miniGameOverlay}>
      <View style={[styles.miniGameCard, { borderColor: accentColor }]}>
        <Text style={styles.miniGameEyebrow}>Mini-game</Text>
        <Text style={styles.miniGameTitle}>{activeMiniGame.label}</Text>
        <Text style={styles.miniGameCopy}>
          Tap all three stars to finish the quick test run.
        </Text>

        <View style={styles.miniGameGrid}>
          {starIds.map((starId) => {
            const collected = collectedIds.includes(starId);
            return (
              <Pressable
                key={starId}
                disabled={collected}
                onPress={() =>
                  setCollectedIds((current) => (current.includes(starId) ? current : [...current, starId]))
                }
                style={[
                  styles.miniGameStar,
                  collected ? styles.miniGameStarDone : null,
                  { borderColor: accentColor },
                ]}
              >
                <Text style={styles.miniGameStarText}>{collected ? "Done" : "Star"}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.miniGameProgress}>
          {complete ? "All stars collected." : `${collectedIds.length} / ${starIds.length} stars`}
        </Text>

        <View style={styles.miniGameActions}>
          <Pressable
            onPress={() => {
              if (complete) {
                onComplete();
                return;
              }
              onClose();
            }}
            style={[styles.miniGameButton, { backgroundColor: accentColor }]}
          >
            <Text style={styles.miniGameButtonText}>{complete ? "Back to world" : "Close"}</Text>
          </Pressable>
        </View>
      </View>
    </View>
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
  const [state, setState] = useState(() => buildInitialWorldState(runtimeManifest, unlockedIds));
  const [offset, setOffset] = useState<WorldOffset>({ x: 0, y: 0 });
  const [characterPosition, setCharacterPosition] = useState<CharacterPosition>({
    x: runtimeManifest.width / 2,
    y: runtimeManifest.height / 2,
  });
  const [ambientBeatIndex, setAmbientBeatIndex] = useState(0);
  const [ambientSequenceDone, setAmbientSequenceDone] = useState(ambientLines.length === 0);
  const [banterIndex, setBanterIndex] = useState<number | null>(null);
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string | null>(null);
  const panStartRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragDistanceRef = useRef(0);
  const viewportRef = useRef<ViewportSize>({ width: 0, height: 0 });
  const cameraInitializedRef = useRef(false);
  const offsetRef = useRef<WorldOffset>({ x: 0, y: 0 });
  const previousUnlockedIdsRef = useRef<string[]>(unlockedIds);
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

  const worldBounds = { width: runtimeManifest.width, height: runtimeManifest.height };

  useEffect(() => {
    setState(buildInitialWorldState(runtimeManifest, unlockedIds));
    previousUnlockedIdsRef.current = unlockedIds;
    setSelectedInventoryItemId(null);
  }, [runtimeManifest]);

  useEffect(() => {
    const previous = previousUnlockedIdsRef.current;
    const newUnlocks = unlockedIds.filter((unlockId) => !previous.includes(unlockId));
    if (newUnlocks.length === 0) {
      previousUnlockedIdsRef.current = unlockedIds;
      return;
    }

    setState((current) => runUnlockGrantedInteraction(runtimeManifest, current, unlockedIds, newUnlocks).state);
    previousUnlockedIdsRef.current = unlockedIds;
  }, [runtimeManifest, unlockedIds]);

  useEffect(() => {
    if (selectedInventoryItemId && !state.inventory.some((item) => item.id === selectedInventoryItemId)) {
      setSelectedInventoryItemId(null);
    }
  }, [selectedInventoryItemId, state.inventory]);

  useEffect(() => {
    setAmbientBeatIndex(0);
    setAmbientSequenceDone(ambientLines.length === 0);
    setBanterIndex(null);
  }, [ambientLines, manifest.id]);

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
  const activeAmbientLine = !ambientSequenceDone ? ambientLines[ambientBeatIndex] ?? null : null;
  const activeBanterLine = banterIndex === null ? null : characterBanterLines[banterIndex] ?? null;
  const activeLine = state.lastLine ?? activeAmbientLine ?? activeBanterLine;
  const selectedInventoryLabel =
    state.inventory.find((item) => item.id === selectedInventoryItemId)?.label ?? selectedInventoryItemId;
  const statusChips = [
    state.lastAnimation ? `Anim: ${state.lastAnimation}` : null,
    state.lastAudioCue ? `Audio: ${state.lastAudioCue}` : null,
    selectedInventoryItemId ? `Using: ${selectedInventoryItemId}` : null,
  ].filter((value): value is string => value !== null);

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

  const commitInteractionResult = (nextState: WorldRuntimeState) => {
    setState(nextState);
    if (nextState.navigationTargetWorldId) {
      onNavigate?.(nextState.navigationTargetWorldId);
    }
  };

  const handleObjectTap = (objectId: string) => {
    const result = selectedInventoryItemId
      ? runItemUseInteraction(runtimeManifest, state, objectId, selectedInventoryItemId, unlockedIds)
      : runTapInteraction(runtimeManifest, state, objectId, unlockedIds);

    if (selectedInventoryItemId) {
      setSelectedInventoryItemId((current) =>
        current && result.state.inventory.some((item) => item.id === current) ? current : null,
      );
    }

    commitInteractionResult(result.state);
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

    if (selectedInventoryItemId) {
      setSelectedInventoryItemId(null);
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
        {visibleObjects.map((object) => {
          const badges = getObjectBadges(object);
          const hint = getObjectHint(object);
          const appliesItemMode =
            selectedInventoryItemId !== null &&
            getApplicableRules(runtimeManifest, object.id).some((rule) => rule.trigger.type === "item_used");

          return (
            <View
              key={object.id}
              style={getObjectStyle(object, state, appliesItemMode ? selectedInventoryItemId : null)}
            >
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
          );
        })}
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

      <View pointerEvents="box-none" style={styles.hudLayer}>
        <View style={styles.topHud}>
          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{manifest.scopeType === "child" ? "Child world" : "Shared world"}</Text>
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
                      onPress={() => setSelectedInventoryItemId((current) => (current === item.id ? null : item.id))}
                      style={[styles.inventoryItem, selected ? styles.inventoryItemSelected : null]}
                    >
                      <Text style={styles.inventoryItemLabel}>{item.label}</Text>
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
        <MiniGameOverlay
          activeMiniGame={state.activeMiniGame}
          accentColor={runtimeManifest.background.accentColor}
          onClose={() => setState((current) => closeMiniGame(current))}
          onComplete={() =>
            setState((current) => ({
              ...closeMiniGame(current),
              lastLine: `${state.activeMiniGame?.label ?? "Mini-game"} complete.`,
            }))
          }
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
  objectBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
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

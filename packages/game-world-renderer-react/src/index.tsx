import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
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
};

type WorldMapProps = {
  map: MapDefinition;
  activeWorldId: string;
  onSelectWorld: (worldId: string) => void;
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

export function GameWorldRenderer({
  manifest,
  unlockedIds,
  slotValues = {},
  onNavigate,
}: GameWorldRendererProps) {
  const runtimeManifest = useMemo(
    () => applyConfigurableSlots(manifest, slotValues),
    [manifest, slotValues],
  );
  const [state, setState] = useState(() => createInitialWorldState(runtimeManifest));

  useEffect(() => {
    setState(createInitialWorldState(runtimeManifest));
  }, [runtimeManifest]);

  const visibleObjects = getVisibleObjects(runtimeManifest, state, unlockedIds);

  return (
    <View style={styles.shell}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View
            style={[
              styles.world,
              {
                width: runtimeManifest.width,
                height: runtimeManifest.height,
                backgroundColor: runtimeManifest.background.groundColor,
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
            <View style={styles.navigationRow}>
              {runtimeManifest.navigation.map((link) => (
                <Pressable key={link.id} onPress={() => onNavigate?.(link.targetWorldId)} style={styles.navChip}>
                  <Text style={styles.navChipText}>{link.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      </ScrollView>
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
  navigationRow: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    gap: spacing.sm,
  },
  navChip: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
  },
  navChipText: {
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

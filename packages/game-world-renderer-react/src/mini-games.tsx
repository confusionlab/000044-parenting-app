import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radii, spacing } from "@repo/design-tokens";
import type { ActiveMiniGame, MiniGameCompletion } from "@repo/game-world-runtime";

export type MiniGameComponentProps = {
  descriptor: ActiveMiniGame;
  accentColor: string;
  onClose: () => void;
  onComplete: (completion?: MiniGameCompletion) => void;
};

export type MiniGameRegistry = Record<string, ComponentType<MiniGameComponentProps>>;

function resolveStarCount(descriptor: ActiveMiniGame) {
  const configured = descriptor.payload.starCount;
  if (typeof configured !== "number" || !Number.isFinite(configured)) {
    return 3;
  }
  return Math.max(1, Math.min(8, Math.floor(configured)));
}

function resolveStarLabel(descriptor: ActiveMiniGame) {
  const configured = descriptor.payload.palette;
  return typeof configured === "string" && configured.trim().length > 0
    ? configured.trim()
    : "Star";
}

function TapStarsMiniGame({
  descriptor,
  accentColor,
  onClose,
  onComplete,
}: MiniGameComponentProps) {
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const starCount = resolveStarCount(descriptor);
  const starLabel = resolveStarLabel(descriptor);
  const starIds = useMemo(
    () => Array.from({ length: starCount }, (_, index) => `${descriptor.miniGameId}-${index + 1}`),
    [descriptor.miniGameId, starCount],
  );
  const complete = collectedIds.length === starIds.length;

  useEffect(() => {
    setCollectedIds([]);
  }, [descriptor.miniGameId, descriptor.token, starCount]);

  return (
    <View style={styles.overlay}>
      <View style={[styles.card, { borderColor: accentColor }]}>
        <Text style={styles.eyebrow}>Mini-game</Text>
        <Text style={styles.title}>{descriptor.label}</Text>
        <Text style={styles.copy}>
          Tap every star to finish this tiny challenge.
        </Text>

        <View style={styles.grid}>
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
                  styles.star,
                  collected ? styles.starDone : null,
                  { borderColor: accentColor },
                ]}
              >
                <Text style={styles.starText}>{collected ? "Done" : starLabel}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.progress}>
          {complete ? "All stars collected." : `${collectedIds.length} / ${starIds.length} stars`}
        </Text>

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              if (complete) {
                onComplete({ miniGameId: descriptor.miniGameId, payload: descriptor.payload });
                return;
              }
              onClose();
            }}
            style={[styles.button, { backgroundColor: accentColor }]}
          >
            <Text style={styles.buttonText}>{complete ? "Back to world" : "Close"}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function UnknownMiniGame({
  descriptor,
  accentColor,
  onClose,
  onComplete,
}: MiniGameComponentProps) {
  return (
    <View style={styles.overlay}>
      <View style={[styles.card, { borderColor: accentColor }]}>
        <Text style={styles.eyebrow}>Mini-game</Text>
        <Text style={styles.title}>{descriptor.label}</Text>
        <Text style={styles.copy}>
          This mini-game is registered in content, but the app does not have a matching renderer yet.
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={() => onComplete({ miniGameId: descriptor.miniGameId, payload: descriptor.payload })} style={[styles.button, { backgroundColor: accentColor }]}>
            <Text style={styles.buttonText}>Complete</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.ghostButton}>
            <Text style={styles.ghostButtonText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export const defaultMiniGameRegistry: MiniGameRegistry = {
  tap_stars: TapStarsMiniGame,
};

export function MiniGameHost(props: MiniGameComponentProps & { registry?: MiniGameRegistry }) {
  const Component = props.registry?.[props.descriptor.miniGameId] ??
    defaultMiniGameRegistry[props.descriptor.miniGameId] ??
    UnknownMiniGame;
  return <Component {...props} />;
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(20, 30, 44, 0.48)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: radii.lg,
    borderWidth: 2,
    backgroundColor: colors.paper,
    padding: spacing.xl,
    gap: spacing.md,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: colors.inkSoft,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.ink,
  },
  copy: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.inkSoft,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  star: {
    minWidth: 92,
    borderRadius: radii.lg,
    borderWidth: 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: "#FFF7EA",
    alignItems: "center",
  },
  starDone: {
    backgroundColor: "#F0FFF1",
  },
  starText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.ink,
  },
  progress: {
    fontSize: 14,
    color: colors.inkSoft,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    alignItems: "center",
  },
  button: {
    borderRadius: radii.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  buttonText: {
    color: "#13202d",
    fontSize: 15,
    fontWeight: "700",
  },
  ghostButton: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.paperStrong,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: "rgba(255, 255, 255, 0.76)",
  },
  ghostButtonText: {
    color: colors.inkSoft,
    fontSize: 14,
    fontWeight: "600",
  },
});

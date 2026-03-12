import { useEffect, useRef } from "react";
import * as Haptics from "expo-haptics";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";

import type { WorldRuntimeState } from "@repo/game-world-runtime";

const audioCueSources = {
  "tiny-bells": require("../../assets/audio/tiny-bells.wav"),
  "unlock-bells": require("../../assets/audio/unlock-bells.wav"),
  "reward-chime": require("../../assets/audio/reward-chime.wav"),
} as const;

function triggerHapticForCue(cueKey: string) {
  switch (cueKey) {
    case "reward-chime":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case "unlock-bells":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    default:
      return Haptics.selectionAsync();
  }
}

export function useKidWorldCues(runtimeState: WorldRuntimeState | null) {
  const tinyBellsPlayer = useAudioPlayer(audioCueSources["tiny-bells"]);
  const unlockBellsPlayer = useAudioPlayer(audioCueSources["unlock-bells"]);
  const rewardChimePlayer = useAudioPlayer(audioCueSources["reward-chime"]);
  const lastAudioTokenRef = useRef<number | null>(null);
  const lastAnimationTokenRef = useRef<number | null>(null);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: "duckOthers",
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const cue = runtimeState?.lastAudioCue;
    if (!cue || cue.token === lastAudioTokenRef.current) {
      return;
    }

    lastAudioTokenRef.current = cue.token;
    void triggerHapticForCue(cue.cueKey);

    const player =
      cue.cueKey === "unlock-bells"
        ? unlockBellsPlayer
        : cue.cueKey === "reward-chime"
          ? rewardChimePlayer
          : tinyBellsPlayer;

    void player.seekTo(0).catch(() => {}).finally(() => {
      player.play();
    });
  }, [rewardChimePlayer, runtimeState?.lastAudioCue, tinyBellsPlayer, unlockBellsPlayer]);

  useEffect(() => {
    const cue = runtimeState?.lastAnimation;
    if (!cue || cue.token === lastAnimationTokenRef.current) {
      return;
    }

    lastAnimationTokenRef.current = cue.token;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [runtimeState?.lastAnimation]);
}

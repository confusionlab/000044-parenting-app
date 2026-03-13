import { useEffect, useRef } from "react";
import * as Haptics from "expo-haptics";
import { NativeModules } from "react-native";

import {
  getLatestAnimationEffect,
  getLatestAudioEffect,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";

const audioCueSources = {
  "tiny-bells": require("../../assets/audio/tiny-bells.wav"),
  "unlock-bells": require("../../assets/audio/unlock-bells.wav"),
  "reward-chime": require("../../assets/audio/reward-chime.wav"),
} as const;

type CueKey = keyof typeof audioCueSources;

type CuePlayer = {
  play(): void;
  seekTo(seconds: number, toleranceMillisBefore?: number, toleranceMillisAfter?: number): Promise<void>;
  remove(): void;
};

type ExpoAudioModule = {
  createAudioPlayer(source: number): CuePlayer;
  setAudioModeAsync(mode: {
    playsInSilentMode: boolean;
    shouldPlayInBackground: boolean;
    interruptionMode: string;
  }): Promise<void>;
};

const expoAudioNativeModule =
  (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo?.modules?.ExpoAudio ??
  NativeModules.ExpoAudio;

const expoAudio = expoAudioNativeModule
  ? (require("expo-audio") as ExpoAudioModule)
  : null;

let hasWarnedAboutMissingExpoAudio = false;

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

function createCuePlayers(): Record<CueKey, CuePlayer> | null {
  if (!expoAudio) {
    return null;
  }

  return {
    "tiny-bells": expoAudio.createAudioPlayer(audioCueSources["tiny-bells"]),
    "unlock-bells": expoAudio.createAudioPlayer(audioCueSources["unlock-bells"]),
    "reward-chime": expoAudio.createAudioPlayer(audioCueSources["reward-chime"]),
  } satisfies Record<CueKey, CuePlayer>;
}

function isCueKey(value: string): value is CueKey {
  return value in audioCueSources;
}

function warnAboutMissingExpoAudio() {
  if (expoAudio || hasWarnedAboutMissingExpoAudio) {
    return;
  }

  hasWarnedAboutMissingExpoAudio = true;
  console.warn(
    "ExpoAudio native module is unavailable. Rebuild the native app or update Expo Go to restore audio cues.",
  );
}

export function useKidWorldCues(runtimeState: WorldRuntimeState | null) {
  const audioPlayersRef = useRef<Record<CueKey, CuePlayer> | null>(null);
  const lastAudioTokenRef = useRef<number | null>(null);
  const lastAnimationTokenRef = useRef<number | null>(null);

  useEffect(() => {
    if (!expoAudio) {
      warnAboutMissingExpoAudio();
      return;
    }

    const players = createCuePlayers();
    if (!players) {
      return;
    }

    audioPlayersRef.current = players;

    return () => {
      Object.values(players).forEach((player) => {
        player.remove();
      });
      audioPlayersRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!expoAudio) {
      return;
    }

    void expoAudio.setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: "duckOthers",
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const cue = runtimeState ? getLatestAudioEffect(runtimeState) : null;
    if (!cue || cue.token === lastAudioTokenRef.current) {
      return;
    }

    lastAudioTokenRef.current = cue.token;
    void triggerHapticForCue(cue.cueKey);

    if (!isCueKey(cue.cueKey)) {
      return;
    }

    const player = audioPlayersRef.current?.[cue.cueKey];
    if (!player) {
      return;
    }

    void player.seekTo(0).catch(() => {}).finally(() => {
      player.play();
    });
  }, [runtimeState]);

  useEffect(() => {
    const cue = runtimeState ? getLatestAnimationEffect(runtimeState) : null;
    if (!cue || cue.token === lastAnimationTokenRef.current) {
      return;
    }

    lastAnimationTokenRef.current = cue.token;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [runtimeState]);
}

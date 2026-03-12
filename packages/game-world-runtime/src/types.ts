import type { LogicAction } from "@repo/game-world-schema";

export type WorldScalar = string | number | boolean;

export type MiniGamePayload = Record<string, WorldScalar>;

export type WorldInventoryItem = {
  id: string;
  label: string;
};

export type WorldAudioCue = {
  cueKey: string;
  token: number;
};

export type WorldAnimationCue = {
  animationKey: string;
  token: number;
};

export type ActiveMiniGame = {
  miniGameId: string;
  label: string;
  payload: MiniGamePayload;
  token: number;
};

export type WorldPersistentState = {
  version: 1;
  contentRevision: string;
  states: Record<string, string>;
  flags: Record<string, boolean>;
  revealedObjectIds: string[];
  hiddenObjectIds: string[];
  processedUnlockIds: string[];
  positions: Record<string, { x: number; y: number }>;
  inventory: WorldInventoryItem[];
  visitCount: number;
  lastEnteredAt: string | null;
  objectTapCounts: Record<string, number>;
};

export type WorldRuntimeState = WorldPersistentState & {
  presentationSequence: number;
  lastLine: string | null;
  lastAnimation: WorldAnimationCue | null;
  lastAudioCue: WorldAudioCue | null;
  navigationTargetWorldId: string | null;
  activeMiniGame: ActiveMiniGame | null;
};

export type LogicResult = {
  state: WorldRuntimeState;
  appliedActions: LogicAction[];
};

export type MiniGameCompletion = {
  miniGameId: string;
  payload?: MiniGamePayload;
};

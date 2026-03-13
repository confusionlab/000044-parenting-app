import type { LogicAction } from "@repo/game-world-schema";

export type WorldScalar = string | number | boolean;

export type MiniGamePayload = Record<string, WorldScalar>;

export type WorldInventoryItem = {
  id: string;
  label: string;
};

export type ActiveMiniGame = {
  miniGameId: string;
  label: string;
  payload: MiniGamePayload;
  token: number;
};

export type WorldLineEffect = {
  type: "line";
  text: string;
  token: number;
};

export type WorldAudioEffect = {
  type: "audio";
  cueKey: string;
  token: number;
};

export type WorldAnimationEffect = {
  type: "animation";
  animationKey: string;
  token: number;
};

export type WorldNavigationEffect = {
  type: "navigation";
  targetWorldId: string;
  token: number;
};

export type WorldRuntimeEffect =
  | WorldLineEffect
  | WorldAudioEffect
  | WorldAnimationEffect
  | WorldNavigationEffect;

export type WorldRuntimeEffectInput =
  | Omit<WorldLineEffect, "token">
  | Omit<WorldAudioEffect, "token">
  | Omit<WorldAnimationEffect, "token">
  | Omit<WorldNavigationEffect, "token">;

export type WorldObjectVisibilityOverride = "default" | "visible" | "hidden";

export type WorldObjectPersistentState = {
  states: Record<string, string>;
  position: { x: number; y: number };
  visibility: WorldObjectVisibilityOverride;
  tapCount: number;
};

export type WorldPersistentState = {
  version: 3;
  contentRevision: string;
  objects: Record<string, WorldObjectPersistentState>;
  inventory: WorldInventoryItem[];
  visitCount: number;
  lastEnteredAt: string | null;
};

export type WorldRuntimeState = WorldPersistentState & {
  processedUnlockIds: string[];
  effectSequence: number;
  effects: WorldRuntimeEffect[];
  activeMiniGame: ActiveMiniGame | null;
};

export type LogicResult = {
  state: WorldRuntimeState;
  appliedActions: LogicAction[];
};

export type MiniGameCompletion = {
  miniGameId: string;
};

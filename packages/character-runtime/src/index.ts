import type {
  MainCharacterScriptDefinition,
  MainCharacterScriptOccasion,
  PrefabInteractionScriptDefinition,
  ScriptBeat,
  ScriptCondition,
} from "@repo/game-world-schema";

export type ScriptContext = {
  version: "v1";
  familyId: string;
  childId: string;
  childName: string;
  selectedCharacterId: string;
  characterVariables: Record<string, string>;
  worldId: string | null;
  prefabId: string | null;
  occasion: MainCharacterScriptOccasion | "prefab_interaction";
  activeQuestCount: number;
  hasAnyPointsToday: boolean;
  totalPointsToday: number;
  pointsBreakdownToday: string;
  latestActionName: string | null;
  recentActionNames: string[];
  recentUnlockName: string | null;
};

export type ResolvedScriptLine = {
  beatId: string;
  text: string;
  source: "line" | "ai_line";
};

export type ResolvedScriptTrace = Array<{
  beatId: string;
  type: ScriptBeat["type"];
  selectedRouteId?: string;
}>;

export type ResolvedScriptRun = {
  runId: string;
  occasion: ScriptContext["occasion"];
  status: "completed";
  generatedAt: string;
  lines: ResolvedScriptLine[];
  trace: ResolvedScriptTrace;
};

export type AiLineHandler = (input: {
  prompt: string;
  context: ScriptContext;
}) => Promise<string | null>;

export type ScriptSource =
  | MainCharacterScriptDefinition
  | PrefabInteractionScriptDefinition;

type ResolveScriptRunInput = {
  runId: string;
  generatedAt: string;
  script: ScriptSource;
  context: ScriptContext;
  llmHandler?: AiLineHandler;
  randomNumber?: () => number;
};

export type ScriptRunState = {
  runId: string;
  generatedAt: string;
  script: ScriptSource;
  context: ScriptContext;
  currentBeatId: string | null;
  awaitingAiBeatId: string | null;
  lines: ResolvedScriptLine[];
  trace: ResolvedScriptTrace;
  visitedBeatIds: string[];
};

export type PendingScriptRun = {
  status: "pending_ai";
  beatId: string;
  prompt: string;
  fallbackText: string;
  skipOnFailure: boolean;
  runState: ScriptRunState;
};

export type ScriptRunStepResult =
  | PendingScriptRun
  | {
      status: "completed";
      run: ResolvedScriptRun;
    };

function getEntryBeatId(
  script: ScriptSource,
  occasion: ScriptContext["occasion"],
): string | null {
  if ("occasion" in script) {
    if (occasion === "prefab_interaction") {
      return null;
    }
    return script.occasion === occasion ? script.entryBeatId : null;
  }
  if (occasion !== "prefab_interaction") {
    return null;
  }
  return script.entryBeatId;
}

function buildVariableMap(context: ScriptContext) {
  return {
    childName: context.childName,
    selectedCharacterId: context.selectedCharacterId,
    characterName:
      context.characterVariables.characterName ?? context.selectedCharacterId,
    worldId: context.worldId ?? "",
    prefabId: context.prefabId ?? "",
    activeQuestCount: String(context.activeQuestCount),
    hasAnyPointsToday: context.hasAnyPointsToday ? "true" : "false",
    totalPointsToday: String(context.totalPointsToday),
    pointsBreakdownToday: context.pointsBreakdownToday,
    latestActionName: context.latestActionName ?? "",
    recentActionNames: context.recentActionNames.join(", "),
    recentUnlockName: context.recentUnlockName ?? "",
    ...context.characterVariables,
  } satisfies Record<string, string>;
}

export function interpolateScriptText(
  template: string,
  context: ScriptContext,
): string {
  const variables: Record<string, string> = buildVariableMap(context);
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (_match, token) => variables[token] ?? "",
  );
}

function evaluateCondition(
  condition: ScriptCondition,
  context: ScriptContext,
): boolean {
  switch (condition.type) {
    case "always":
      return true;
    case "has_done_action_today":
      return Boolean(context.latestActionName || context.recentActionNames[0]);
    case "has_any_points_today":
      return context.hasAnyPointsToday || context.totalPointsToday > 0;
    case "has_active_quests":
      return context.activeQuestCount > 0;
    case "prefab_id_is":
      return context.prefabId === condition.prefabId;
    case "world_id_is":
      return context.worldId === condition.worldId;
    case "has_recent_unlock":
      return Boolean(context.recentUnlockName);
    default:
      return false;
  }
}

function chooseWeightedRouteIndex(
  weights: readonly number[],
  randomNumber: () => number,
) {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) {
    return 0;
  }
  let cursor = randomNumber() * totalWeight;
  for (const [index, weight] of weights.entries()) {
    cursor -= weight;
    if (cursor < 0) {
      return index;
    }
  }
  return Math.max(0, weights.length - 1);
}

function getBeatById(script: ScriptSource) {
  return new Map(script.beats.map((beat) => [beat.id, beat]));
}

function buildResolvedScriptRun(runState: ScriptRunState): ResolvedScriptRun {
  return {
    runId: runState.runId,
    occasion: runState.context.occasion,
    status: "completed",
    generatedAt: runState.generatedAt,
    lines: runState.lines,
    trace: runState.trace,
  };
}

function walkScriptRun(
  runState: ScriptRunState,
  randomNumber: () => number,
): ScriptRunStepResult {
  const beatById = getBeatById(runState.script);
  const lines = [...runState.lines];
  const trace = [...runState.trace];
  const visited = new Set(runState.visitedBeatIds);
  let currentBeatId = runState.currentBeatId;

  while (currentBeatId) {
    const currentBeat = beatById.get(currentBeatId);
    if (!currentBeat) {
      throw new Error(`Missing beat "${currentBeatId}".`);
    }

    if (visited.has(currentBeat.id)) {
      throw new Error(
        `Scripts must be acyclic in v1. Beat "${currentBeat.id}" was visited twice.`,
      );
    }

    if (currentBeat.type === "line") {
      visited.add(currentBeat.id);
      const text = interpolateScriptText(currentBeat.text, runState.context)
        .replace(/\s{2,}/g, " ")
        .trim();
      if (text) {
        lines.push({
          beatId: currentBeat.id,
          text,
          source: "line",
        });
      }
      trace.push({ beatId: currentBeat.id, type: currentBeat.type });
      currentBeatId = currentBeat.nextBeatId;
      continue;
    }

    if (currentBeat.type === "ai_line") {
      const prompt = interpolateScriptText(
        currentBeat.prompt,
        runState.context,
      ).trim();
      const fallbackText = currentBeat.fallbackText
        ? interpolateScriptText(
            currentBeat.fallbackText,
            runState.context,
          ).trim()
        : "";

      return {
        status: "pending_ai",
        beatId: currentBeat.id,
        prompt,
        fallbackText,
        skipOnFailure: currentBeat.skipOnFailure,
        runState: {
          ...runState,
          currentBeatId: currentBeat.id,
          awaitingAiBeatId: currentBeat.id,
          lines,
          trace,
          visitedBeatIds: [...visited],
        },
      };
    }

    visited.add(currentBeat.id);

    if (currentBeat.mode === "condition") {
      const route = currentBeat.routes.find((candidate) =>
        evaluateCondition(candidate.condition, runState.context),
      );
      if (!route) {
        throw new Error(
          `Condition branch "${currentBeat.id}" did not match any route.`,
        );
      }
      trace.push({
        beatId: currentBeat.id,
        type: currentBeat.type,
        selectedRouteId: route.id,
      });
      currentBeatId = route.nextBeatId;
      continue;
    }

    const routeIndex = chooseWeightedRouteIndex(
      currentBeat.routes.map((route) => route.weight),
      randomNumber,
    );
    const route = currentBeat.routes[routeIndex];
    if (!route) {
      throw new Error(`Random branch "${currentBeat.id}" has no routes.`);
    }
    trace.push({
      beatId: currentBeat.id,
      type: currentBeat.type,
      selectedRouteId: route.id,
    });
    currentBeatId = route.nextBeatId;
  }

  return {
    status: "completed",
    run: buildResolvedScriptRun({
      ...runState,
      currentBeatId: null,
      awaitingAiBeatId: null,
      lines,
      trace,
      visitedBeatIds: [...visited],
    }),
  };
}

export function startScriptRun(
  input: Omit<ResolveScriptRunInput, "llmHandler">,
): ScriptRunStepResult | null {
  const entryBeatId = getEntryBeatId(input.script, input.context.occasion);
  if (!entryBeatId) {
    return null;
  }

  if (!getBeatById(input.script).has(entryBeatId)) {
    throw new Error(`Missing entry beat "${entryBeatId}".`);
  }

  return walkScriptRun(
    {
      runId: input.runId,
      generatedAt: input.generatedAt,
      script: input.script,
      context: input.context,
      currentBeatId: entryBeatId,
      awaitingAiBeatId: null,
      lines: [],
      trace: [],
      visitedBeatIds: [],
    },
    input.randomNumber ?? Math.random,
  );
}

export function continueScriptRun(
  runState: ScriptRunState,
  options: {
    aiText: string | null;
    randomNumber?: () => number;
  },
): ScriptRunStepResult {
  const awaitingAiBeatId = runState.awaitingAiBeatId;
  if (!awaitingAiBeatId || runState.currentBeatId !== awaitingAiBeatId) {
    throw new Error("Script run is not waiting on an AI beat.");
  }

  const beat = getBeatById(runState.script).get(awaitingAiBeatId);
  if (!beat || beat.type !== "ai_line") {
    throw new Error(`AI beat "${awaitingAiBeatId}" was not found.`);
  }

  const visited = new Set(runState.visitedBeatIds);
  if (visited.has(beat.id)) {
    throw new Error(
      `Scripts must be acyclic in v1. Beat "${beat.id}" was visited twice.`,
    );
  }
  visited.add(beat.id);

  const lines = [...runState.lines];
  const trace = [...runState.trace];
  const fallbackText = beat.fallbackText
    ? interpolateScriptText(beat.fallbackText, runState.context).trim()
    : "";
  const text = (options.aiText ?? fallbackText).trim();
  if (!text && !beat.skipOnFailure) {
    throw new Error(
      `AI beat "${beat.id}" did not resolve and cannot be skipped.`,
    );
  }
  if (text) {
    lines.push({
      beatId: beat.id,
      text,
      source: "ai_line",
    });
  }
  trace.push({ beatId: beat.id, type: beat.type });

  return walkScriptRun(
    {
      ...runState,
      currentBeatId: beat.nextBeatId,
      awaitingAiBeatId: null,
      lines,
      trace,
      visitedBeatIds: [...visited],
    },
    options.randomNumber ?? Math.random,
  );
}

export async function resolveScriptRun(
  input: ResolveScriptRunInput,
): Promise<ResolvedScriptRun | null> {
  let result = startScriptRun(input);
  if (!result) {
    return null;
  }

  while (result.status === "pending_ai") {
    const aiText =
      result.prompt && input.llmHandler
        ? await input.llmHandler({
            prompt: result.prompt,
            context: result.runState.context,
          })
        : null;
    result = continueScriptRun(result.runState, {
      aiText,
      randomNumber: input.randomNumber,
    });
  }

  return result.run;
}

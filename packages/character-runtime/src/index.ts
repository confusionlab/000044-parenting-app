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

type ScriptSource =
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

function isMainCharacterScriptDefinition(
  script: ScriptSource,
): script is MainCharacterScriptDefinition {
  return "entryByOccasion" in script;
}

function getEntryBeatId(
  script: ScriptSource,
  occasion: ScriptContext["occasion"],
): string | null {
  if (isMainCharacterScriptDefinition(script)) {
    if (occasion === "prefab_interaction") {
      return null;
    }
    return script.entryByOccasion[occasion] ?? null;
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
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, token) =>
    variables[token] ?? "",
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

export async function resolveScriptRun(
  input: ResolveScriptRunInput,
): Promise<ResolvedScriptRun | null> {
  const entryBeatId = getEntryBeatId(input.script, input.context.occasion);
  if (!entryBeatId) {
    return null;
  }

  const beatById = new Map(input.script.beats.map((beat) => [beat.id, beat]));
  const entryBeat = beatById.get(entryBeatId);
  if (!entryBeat) {
    throw new Error(`Missing entry beat "${entryBeatId}".`);
  }

  const lines: ResolvedScriptLine[] = [];
  const trace: ResolvedScriptTrace = [];
  const visited = new Set<string>();
  const randomNumber = input.randomNumber ?? Math.random;
  let currentBeat: ScriptBeat | undefined = entryBeat;

  while (currentBeat) {
    if (visited.has(currentBeat.id)) {
      throw new Error(
        `Scripts must be acyclic in v1. Beat "${currentBeat.id}" was visited twice.`,
      );
    }
    visited.add(currentBeat.id);

    if (currentBeat.type === "line") {
      const text = interpolateScriptText(currentBeat.text, input.context)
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
      currentBeat = currentBeat.nextBeatId
        ? beatById.get(currentBeat.nextBeatId)
        : undefined;
      continue;
    }

    if (currentBeat.type === "ai_line") {
      const prompt = interpolateScriptText(currentBeat.prompt, input.context).trim();
      const fallbackText = currentBeat.fallbackText
        ? interpolateScriptText(currentBeat.fallbackText, input.context).trim()
        : "";
      const aiText = prompt && input.llmHandler
        ? await input.llmHandler({
            prompt,
            context: input.context,
          })
        : null;
      const text = (aiText ?? fallbackText).trim();
      if (!text && !currentBeat.skipOnFailure) {
        throw new Error(
          `AI beat "${currentBeat.id}" did not resolve and cannot be skipped.`,
        );
      }
      if (text) {
        lines.push({
          beatId: currentBeat.id,
          text,
          source: "ai_line",
        });
      }
      trace.push({ beatId: currentBeat.id, type: currentBeat.type });
      currentBeat = currentBeat.nextBeatId
        ? beatById.get(currentBeat.nextBeatId)
        : undefined;
      continue;
    }

    if (currentBeat.mode === "condition") {
      const route = currentBeat.routes.find((candidate) =>
        evaluateCondition(candidate.condition, input.context),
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
      currentBeat = beatById.get(route.nextBeatId);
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
    currentBeat = beatById.get(route.nextBeatId);
  }

  return {
    runId: input.runId,
    occasion: input.context.occasion,
    status: "completed",
    generatedAt: input.generatedAt,
    lines,
    trace,
  };
}

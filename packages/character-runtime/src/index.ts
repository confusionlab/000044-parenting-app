import { createStableId, type PreparedMessage } from "@repo/domain";
import type { ScriptPackDefinition } from "@repo/game-world-schema";

type ScriptCondition =
  | { type: "always" }
  | { type: "has_recent_unlock" }
  | { type: "has_parent_note" }
  | { type: "repeat_open" };

type ScriptBlock =
  | {
      type: "literal_pool";
      id: string;
      lines: readonly {
        text: string;
        weight: number;
      }[];
      conditions: readonly ScriptCondition[];
    }
  | {
      type: "template_line";
      id: string;
      template: string;
      conditions: readonly ScriptCondition[];
    }
  | {
      type: "live_stat_block";
      id: string;
      statKey: string;
      prefix: string;
      suffix: string;
      conditions: readonly ScriptCondition[];
    }
  | {
      type: "llm_block";
      id: string;
      promptHint: string;
      maxSentences: number;
      conditions: readonly ScriptCondition[];
    };

export type ScriptPackInput = {
  id: string;
  characterId: string;
  blocksByOccasion: Record<string, readonly ScriptBlock[]>;
};

export type CharacterContext = {
  familyId: string;
  childId: string;
  childName: string;
  reason: string;
  generatedAt: string;
  activeQuestCount: number;
  recentPoints: number;
  recentActionNames: string[];
  recentUnlockName: string | null;
  latestParentNote: string | null;
  isRepeatOpen: boolean;
};

export type LlmBlockHandler = (input: {
  promptHint: string;
  context: CharacterContext;
  maxSentences: number;
}) => Promise<string>;

function seedFromContext(context: CharacterContext, blockId: string): number {
  return Array.from(
    `${context.childId}:${context.reason}:${context.generatedAt.slice(0, 10)}:${blockId}`,
  ).reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

function blockApplies(
  conditions: readonly ScriptCondition[],
  context: CharacterContext,
): boolean {
  return conditions.every((condition) => {
    switch (condition.type) {
      case "always":
        return true;
      case "has_recent_unlock":
        return Boolean(context.recentUnlockName);
      case "has_parent_note":
        return Boolean(context.latestParentNote);
      case "repeat_open":
        return context.isRepeatOpen;
      default:
        return false;
    }
  });
}

function applyTemplate(template: string, context: CharacterContext): string {
  return template
    .replaceAll("{{childName}}", context.childName)
    .replaceAll("{{activeQuestCount}}", String(context.activeQuestCount))
    .replaceAll("{{recentPoints}}", String(context.recentPoints))
    .replaceAll("{{unlockName}}", context.recentUnlockName ?? "a new wonder");
}

function renderLiveStatBlock(statKey: string, context: CharacterContext): string {
  switch (statKey) {
    case "recent_actions":
      return String(context.recentActionNames.length);
    case "recent_points":
      return String(context.recentPoints);
    case "active_quests":
      return String(context.activeQuestCount);
    case "unlock_count":
      return context.recentUnlockName ? "1" : "0";
    default:
      return "0";
  }
}

async function renderBlock(
  block: ScriptBlock,
  context: CharacterContext,
  llmHandler?: LlmBlockHandler,
): Promise<string | null> {
  if (!blockApplies(block.conditions, context)) {
    return null;
  }

  switch (block.type) {
    case "literal_pool": {
      const totalWeight = block.lines.reduce((sum: number, line) => sum + line.weight, 0);
      const seed = seedFromContext(context, block.id) % totalWeight;
      let rolling = 0;
      for (const line of block.lines) {
        rolling += line.weight;
        if (seed < rolling) {
          return line.text;
        }
      }
      return block.lines[0]?.text ?? null;
    }
    case "template_line":
      return applyTemplate(block.template, context);
    case "live_stat_block":
      return `${block.prefix}${renderLiveStatBlock(block.statKey, context)}${block.suffix}`.trim();
    case "llm_block":
      if (llmHandler) {
        return llmHandler({
          promptHint: block.promptHint,
          context,
          maxSentences: block.maxSentences,
        });
      }
      if (context.latestParentNote) {
        return `Your grown-up noticed: ${context.latestParentNote}`;
      }
      return null;
    default:
      return null;
  }
}

export async function prepareCharacterMessage(params: {
  scriptPack: ScriptPackInput | ScriptPackDefinition;
  context: CharacterContext;
  llmHandler?: LlmBlockHandler;
}): Promise<PreparedMessage> {
  const blocks = params.scriptPack.blocksByOccasion[params.context.reason] ?? [];
  const lines: PreparedMessage["lines"] = [];

  for (const block of blocks) {
    const text = await renderBlock(block, params.context, params.llmHandler);
    if (!text) {
      continue;
    }
    const tone: PreparedMessage["lines"][number]["tone"] =
      block.id.includes("unlock") || block.id.includes("hello")
        ? "celebration"
        : params.context.latestParentNote
          ? "encouragement"
          : "neutral";
    lines.push({
      id: block.id,
      text,
      tone,
    });
  }

  if (lines.length === 0) {
    lines.push({
      id: "fallback",
      text: `Hi ${params.context.childName}. Your world is ready whenever you are.`,
      tone: "neutral",
    });
  }

  return {
    messageId: createStableId("msg"),
    familyId: params.context.familyId,
    childId: params.context.childId,
    reason: params.context.reason,
    lines,
    badges: params.context.recentUnlockName ? ["unlock"] : [],
    generatedAt: params.context.generatedAt,
    expiresAt: null,
  };
}

"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Image,
  ImageBackground,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { colors, radii, spacing } from "@repo/design-tokens";
import {
  continueScriptRun,
  startScriptRun,
  type ResolvedScriptRun,
  type ScriptContext,
} from "@repo/character-runtime";
import { api } from "@repo/convex";
import {
  getCharacterDefinition,
  getCompiledAssets,
  getExposedWorldParameters,
  getInitialWorldForScope,
  getMainCharacterScriptForOccasion,
  getPrefabInteractionScriptForWorld,
  getPrimaryCharacterDefinition,
  getPrimaryMapWorlds,
  getPrimaryWorldMap,
} from "@repo/game-world-content";
import type {
  CharacterDefinition,
  ParameterValue,
} from "@repo/game-world-schema";
import type {
  WorldPersistentState,
  WorldRuntimeState,
} from "@repo/game-world-runtime";
import {
  GameWorldRenderer,
  WorldMap,
  type CharacterJumpMotionConfig,
} from "@repo/game-world-renderer-react";
import { AppButton, SectionHeading, Surface } from "@repo/ui-native";
import { MapPin, Star } from "phosphor-react-native";

import { getNativeEnvStatus } from "../../lib/env";
import { KidBottomNav, type KidPanel } from "./kid-bottom-nav";
import { KidTicketCard } from "./kid-ticket-card";
import { useKidWorldCues } from "./use-kid-world-cues";
import { useKidWorldPersistence } from "./use-kid-world-persistence";

const kidQuestScrollImage = require("../../assets/scroll.png");
const kidQuestScrollSource = Image.resolveAssetSource(kidQuestScrollImage);
const kidQuestScrollAspectRatio =
  kidQuestScrollSource.width && kidQuestScrollSource.height
    ? kidQuestScrollSource.width / kidQuestScrollSource.height
    : 303 / 419;

const emptyWorldStates = [] as const;
const emptyMutableWorldStates: Array<{
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  state: Partial<WorldPersistentState>;
  updatedAt: string;
}> = [];
const emptyUnlockedIds: string[] = [];
const emptyAmbientLines: string[] = [];
const emptyParameterValues: Record<string, ParameterValue> = {};
const compiledAssets = getCompiledAssets();
const imageParameterKeys = new Set(
  getExposedWorldParameters()
    .filter((parameter) => parameter.valueType === "image")
    .map((parameter) => parameter.key),
);
const nativeEnv = getNativeEnvStatus();
const kidCharacterMotion: CharacterJumpMotionConfig = {
  followDelayMs: 60,
  betweenJumpDelayMs: 30,
  maxJumpDistancePx: 132,
  minJumpDurationMs: 270,
  maxJumpDurationMs: 430,
  jumpDurationPerPx: 2.1,
  minJumpHeightPx: 18,
  maxJumpHeightPx: 56,
  jumpHeightPerPx: 0.22,
  anticipationFraction: 0.15,
  landingFraction: 0.18,
  anticipationPullbackPx: 7,
  contactSquash: 0.22,
  contactStretch: 0.17,
  airborneStretch: 0.15,
  leanDegrees: 8,
  shadowScaleDrop: 0.32,
  shadowOpacityDrop: 0.1,
};

const kidPanelSectionColors: Record<KidPanel, string> = {
  actions: "#ffecf7",
  points: "#e8f6ff",
  quests: "#e2f8d8",
  tickets: "#efe1ff",
};

type ScriptOccasion = "app_open" | "character_tap" | "prefab_interaction";

type SpeechRun = ResolvedScriptRun;

type KidSpeechHome = {
  child: {
    id: string;
    name: string;
    selectedCharacterId: string;
    characterDisplayName: string;
  };
  recentActivity: Array<{
    kind: string;
    title: string;
  }>;
  activeQuests: Array<unknown>;
  todayPointsSummary: {
    total: number;
    byPointType: Array<{
      amount: number;
      pointTypeName: string;
    }>;
  };
};

type KidPendingRequest =
  | {
      kind: "action";
      actionDefinitionId: string;
      actionName: string;
    }
  | {
      kind: "ticket";
      ticketDefinitionId: string;
      ticketName: string;
    };

type KidQuestCardItem = {
  key: string;
  questName: string;
  challengeText: string;
  progressLabel: string;
  rewardLabel: string | null;
};

function kidGetPointTypeLabel(
  home: { pointTypes: Array<{ id: string; name: string }> },
  pointTypeId: string,
) {
  return (
    home.pointTypes.find((pointType) => pointType.id === pointTypeId)?.name ??
    pointTypeId
  );
}

function kidFormatPointAmount(
  home: { pointTypes: Array<{ id: string; name: string }> },
  pointTypeId: string,
  amount: number,
  options?: { showPlus?: boolean },
) {
  const prefix = options?.showPlus ? "+" : "";
  return `${prefix}${amount} ${kidGetPointTypeLabel(home, pointTypeId)}`;
}

function kidGetRequestPrompt(request: KidPendingRequest) {
  return request.kind === "action"
    ? `Did you do ${request.actionName}?`
    : `Do you want ${request.ticketName}?`;
}

function kidParameterTextMap(
  entries:
    | Array<{
        parameterKey: string;
        value: ParameterValue;
      }>
    | undefined,
) {
  return Object.fromEntries(
    (entries ?? []).map((entry) => [entry.parameterKey, entry.value]),
  );
}

function kidFormatList(items: string[]) {
  if (items.length <= 1) {
    return items[0] ?? "0 points";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function kidFormatPointsBreakdownToday(home: KidSpeechHome) {
  return kidFormatList(
    home.todayPointsSummary.byPointType.map(
      (entry) => `${entry.amount} ${entry.pointTypeName}`,
    ),
  );
}

function kidGetRecentActionNames(home: KidSpeechHome) {
  return home.recentActivity
    .filter((entry) => entry.kind === "action")
    .slice(0, 5)
    .map((entry) => entry.title)
    .filter(Boolean);
}

function kidGetCharacterSpeechName(
  selectedCharacter: Pick<
    CharacterDefinition,
    "name" | "scriptVariables"
  > | null,
  characterDisplayName: string,
  selectedCharacterId: string,
) {
  return (
    characterDisplayName ||
    selectedCharacter?.scriptVariables.characterName ||
    selectedCharacter?.name ||
    selectedCharacterId
  );
}

function kidBuildThinkingLineText(
  selectedCharacter: Pick<
    CharacterDefinition,
    "name" | "scriptVariables"
  > | null,
  characterDisplayName: string,
  selectedCharacterId: string,
) {
  return `${kidGetCharacterSpeechName(
    selectedCharacter,
    characterDisplayName,
    selectedCharacterId,
  )} is thinking...`;
}

function buildKidScriptContext({
  familyId,
  home,
  selectedCharacter,
  occasion,
  worldId,
  prefabId,
}: {
  familyId: string;
  home: KidSpeechHome;
  selectedCharacter: Pick<
    CharacterDefinition,
    "scriptVariables" | "name"
  > | null;
  occasion: ScriptOccasion;
  worldId: string | null;
  prefabId: string | null;
}): ScriptContext {
  const recentActionNames = kidGetRecentActionNames(home);
  const characterName = kidGetCharacterSpeechName(
    selectedCharacter,
    home.child.characterDisplayName,
    home.child.selectedCharacterId,
  );

  return {
    version: "v1",
    familyId,
    childId: home.child.id,
    childName: home.child.name,
    selectedCharacterId: home.child.selectedCharacterId,
    characterVariables: {
      ...(selectedCharacter?.scriptVariables ?? {}),
      characterName,
    },
    worldId,
    prefabId,
    occasion,
    activeQuestCount: home.activeQuests.length,
    hasAnyPointsToday: home.todayPointsSummary.total > 0,
    totalPointsToday: home.todayPointsSummary.total,
    pointsBreakdownToday: kidFormatPointsBreakdownToday(home),
    latestActionName: recentActionNames[0] ?? null,
    recentActionNames,
    recentUnlockName:
      home.recentActivity.find((entry) => entry.kind === "unlock")?.title ??
      null,
  };
}

function buildSpeechRun(
  runId: string,
  occasion: ScriptOccasion,
  generatedAt: string,
  lines: SpeechRun["lines"],
  trace: SpeechRun["trace"] = [],
): SpeechRun {
  return {
    runId,
    occasion,
    status: "completed",
    generatedAt,
    lines,
    trace,
  };
}

function createLocalRunId() {
  const randomPart = Math.floor(Math.random() * 0x100000000)
    .toString(36)
    .padStart(7, "0");
  return `run_${Date.now().toString(36)}${randomPart}`;
}

function KidLabeledInput({
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      secureTextEntry={secureTextEntry}
      style={styles.kidInput}
      placeholderTextColor={colors.inkSoft}
    />
  );
}

function KidLoadingScreen({ label }: { label: string }) {
  return (
    <SafeAreaView style={styles.kidSafeArea}>
      <StatusBar style="light" />
      <View style={styles.kidLoadingScreen}>
        <Surface tone="paper">
          <Text style={styles.kidListSubtitle}>{label}</Text>
        </Surface>
      </View>
    </SafeAreaView>
  );
}

function KidModeShellSession({
  familyId,
  childId,
  onExit,
}: {
  familyId: string;
  childId: string;
  onExit: () => void;
}) {
  const insets = useSafeAreaInsets();
  const home = useQuery(api.kid.kidHome, { familyId, childId });
  const generateAiBeatLine = useAction(api.characterNode.generateAiBeatLine);
  const saveWorldState = useMutation(api.kid.saveWorldState);
  const requestTicketPurchase = useMutation(api.events.requestTicketPurchase);
  const submitActionRequest = useMutation(api.events.submitChildActionRequest);
  const verifyParentPin = useMutation(api.families.verifyParentPin);
  const [kidPanel, setKidPanel] = useState<KidPanel>("points");
  const [kidActiveWorldId, setKidActiveWorldId] = useState<string | null>(null);
  const [kidExitPin, setKidExitPin] = useState("");
  const [kidShowUiPanel, setKidShowUiPanel] = useState(false);
  const [kidShowMapPanel, setKidShowMapPanel] = useState(false);
  const [kidShowExitPrompt, setKidShowExitPrompt] = useState(false);
  const [kidPendingRequest, setKidPendingRequest] =
    useState<KidPendingRequest | null>(null);
  const [kidRequestError, setKidRequestError] = useState<string | null>(null);
  const [kidSubmittingRequest, setKidSubmittingRequest] = useState(false);
  const [kidError, setKidError] = useState<string | null>(null);
  const [kidRuntimeState, setKidRuntimeState] =
    useState<WorldRuntimeState | null>(null);
  const [kidQuestRailHeight, setKidQuestRailHeight] = useState<number | null>(
    null,
  );
  const [activeSpeechRun, setActiveSpeechRun] = useState<SpeechRun | null>(
    null,
  );
  const [pendingSpeechOccasion, setPendingSpeechOccasion] =
    useState<ScriptOccasion | null>(null);
  const speechRequestTokenRef = useRef(0);
  const speechOwnerKeyRef = useRef(`${familyId}:${childId}`);
  const speechOwnerKey = `${familyId}:${childId}`;
  speechOwnerKeyRef.current = speechOwnerKey;
  const hasRequestedAppOpenRef = useRef<string | null>(null);
  const worldMap = useMemo(() => getPrimaryWorldMap(), []);
  const availableWorlds = useMemo(() => getPrimaryMapWorlds(), []);
  const personalWorld = useMemo(() => getInitialWorldForScope("child"), []);
  const sharedWorld = useMemo(
    () => getInitialWorldForScope("family_shared"),
    [],
  );
  const worldStates = home?.worldStates ?? emptyMutableWorldStates;
  const worldParameterValues = home?.worldParameterValues ?? emptyWorldStates;
  const selectedCharacter = useMemo(
    () =>
      getCharacterDefinition(home?.child.selectedCharacterId ?? "") ??
      getPrimaryCharacterDefinition(),
    [home?.child.selectedCharacterId],
  );
  const sharedUnlockedIds = home?.sharedUnlockedIds ?? emptyUnlockedIds;
  const unlockedIds = home?.unlockedIds ?? emptyUnlockedIds;
  const { getInitialPersistentState, persistWorldState } =
    useKidWorldPersistence({
      familyId,
      childId,
      worldStates,
      saveWorldState,
      onSaveError: setKidError,
    });
  useKidWorldCues(kidRuntimeState);

  useEffect(() => {
    const defaultWorldId = personalWorld?.id ?? availableWorlds[0]?.id ?? null;
    if (defaultWorldId) {
      setKidActiveWorldId((current) => current ?? defaultWorldId);
    }
  }, [availableWorlds, personalWorld?.id]);

  useEffect(() => {
    if (!availableWorlds.length) {
      return;
    }
    if (
      !kidActiveWorldId ||
      availableWorlds.some((world) => world.id === kidActiveWorldId)
    ) {
      return;
    }
    setKidActiveWorldId(personalWorld?.id ?? availableWorlds[0]?.id ?? null);
  }, [availableWorlds, personalWorld?.id, kidActiveWorldId]);

  const kidActiveWorld = useMemo(
    () =>
      availableWorlds.find((world) => world.id === kidActiveWorldId) ??
      personalWorld ??
      sharedWorld ??
      availableWorlds[0] ??
      null,
    [availableWorlds, kidActiveWorldId, personalWorld, sharedWorld],
  );
  const kidActiveWorldUnlockedIds = useMemo(
    () =>
      kidActiveWorld?.scopeType === "family_shared"
        ? sharedUnlockedIds
        : unlockedIds,
    [kidActiveWorld?.scopeType, sharedUnlockedIds, unlockedIds],
  );
  const kidInitialPersistentState = useMemo(
    () => getInitialPersistentState(kidActiveWorld),
    [getInitialPersistentState, kidActiveWorld],
  );
  const parameterMediaIds = useMemo(() => {
    if (!worldParameterValues.length) {
      return [] as string[];
    }

    return Array.from(
      new Set(
        worldParameterValues
          .filter(
            (parameterValue) =>
              imageParameterKeys.has(parameterValue.parameterKey) &&
              typeof parameterValue.value === "string" &&
              ((parameterValue.ownerScopeType === "child" &&
                parameterValue.ownerScopeId === childId) ||
                (parameterValue.ownerScopeType === "family_shared" &&
                  parameterValue.ownerScopeId === familyId)),
          )
          .filter(
            (
              parameterValue,
            ): parameterValue is typeof parameterValue & {
              value: string;
            } => typeof parameterValue.value === "string",
          )
          .map((parameterValue) => parameterValue.value)
          .sort(),
      ),
    );
  }, [childId, familyId, worldParameterValues]);
  const mediaUrlMap =
    useQuery(api.media.getMediaUrlMap, {
      familyId,
      mediaIds: parameterMediaIds,
    }) ?? {};
  const kidParameterValues = useMemo(() => {
    if (!worldParameterValues.length) {
      return emptyParameterValues;
    }

    return kidParameterTextMap(
      worldParameterValues
        .filter(
          (parameterValue) =>
            (parameterValue.ownerScopeType === "child" &&
              parameterValue.ownerScopeId === childId) ||
            (parameterValue.ownerScopeType === "family_shared" &&
              parameterValue.ownerScopeId === familyId),
        )
        .map((parameterValue) =>
          imageParameterKeys.has(parameterValue.parameterKey) &&
          typeof parameterValue.value === "string" &&
          mediaUrlMap[parameterValue.value]
            ? {
                ...parameterValue,
                value: mediaUrlMap[parameterValue.value] as ParameterValue,
              }
            : parameterValue,
        ),
    );
  }, [childId, familyId, mediaUrlMap, worldParameterValues]);
  const kidAmbientLines = useMemo(
    () => activeSpeechRun?.lines.map((line) => line.text) ?? emptyAmbientLines,
    [activeSpeechRun],
  );
  const kidAmbientSequenceKey = activeSpeechRun?.runId ?? null;
  const kidAmbientSequencePending = pendingSpeechOccasion !== null;
  const kidPointBalances = useMemo(() => {
    if (!home) {
      return [] as Array<{
        pointTypeId: string;
        pointTypeName: string;
        value: number;
      }>;
    }

    const seen = new Set<string>();
    const pointTypeBalances = home.pointTypes.map((pointType) => {
      seen.add(pointType.id);
      return {
        pointTypeId: pointType.id,
        pointTypeName: pointType.name,
        value: home.balances[pointType.id] ?? 0,
      };
    });

    const fallbackBalances = Object.entries(home.balances)
      .filter(([pointTypeId]) => !seen.has(pointTypeId))
      .map(([pointTypeId, value]) => ({
        pointTypeId,
        pointTypeName: kidGetPointTypeLabel(home, pointTypeId),
        value,
      }));

    return [...pointTypeBalances, ...fallbackBalances];
  }, [home]);
  const kidActiveQuests: KidQuestCardItem[] = (home?.activeQuests ?? []).map(
    (quest) => ({
      key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}`,
      questName: quest.questName,
      challengeText: quest.challengeLabel,
      progressLabel: quest.progressLabel,
      rewardLabel: quest.unlockName ?? null,
    }),
  );

  const dismissKidRequestConfirmation = useCallback(() => {
    setKidPendingRequest(null);
    setKidRequestError(null);
    setKidSubmittingRequest(false);
  }, []);

  const closeKidPanels = useCallback(() => {
    setKidShowUiPanel(false);
    setKidShowMapPanel(false);
    setKidShowExitPrompt(false);
    setKidExitPin("");
    setKidError(null);
    dismissKidRequestConfirmation();
  }, [dismissKidRequestConfirmation]);
  const confirmKidRequest = useCallback(() => {
    if (!kidPendingRequest || kidSubmittingRequest) {
      return;
    }

    setKidRequestError(null);
    setKidSubmittingRequest(true);

    void (async () => {
      try {
        if (kidPendingRequest.kind === "action") {
          await submitActionRequest({
            familyId,
            childId,
            actionDefinitionId: kidPendingRequest.actionDefinitionId,
          });
        } else {
          await requestTicketPurchase({
            familyId,
            childId,
            ticketDefinitionId: kidPendingRequest.ticketDefinitionId,
          });
        }

        setKidPendingRequest(null);
      } catch (requestError) {
        setKidRequestError(
          requestError instanceof Error
            ? requestError.message
            : "Could not send that yet.",
        );
      } finally {
        setKidSubmittingRequest(false);
      }
    })();
  }, [
    childId,
    familyId,
    kidPendingRequest,
    kidSubmittingRequest,
    requestTicketPurchase,
    submitActionRequest,
  ]);
  const handlePersistentStateChange = useCallback(
    (state: WorldPersistentState) => {
      if (!kidActiveWorld) {
        return;
      }

      persistWorldState(kidActiveWorld, state);
    },
    [kidActiveWorld, persistWorldState],
  );
  const requestSpeechRun = useCallback(
    (occasion: ScriptOccasion, options?: { prefabId?: string | null }) => {
      if (!home || !kidActiveWorld) {
        return false;
      }
      const requestOwnerKey = speechOwnerKey;
      if (speechOwnerKeyRef.current !== requestOwnerKey) {
        return false;
      }
      if (pendingSpeechOccasion || activeSpeechRun) {
        return false;
      }

      const script =
        occasion === "prefab_interaction"
          ? options?.prefabId
            ? getPrefabInteractionScriptForWorld(
                kidActiveWorld.id,
                options.prefabId,
              )
            : null
          : getMainCharacterScriptForOccasion(occasion);
      if (!script) {
        return false;
      }

      const runId = createLocalRunId();
      const generatedAt = new Date().toISOString();
      const context = buildKidScriptContext({
        familyId,
        home,
        selectedCharacter,
        occasion,
        worldId: kidActiveWorld.id,
        prefabId: options?.prefabId ?? null,
      });
      const thinkingLineText = kidBuildThinkingLineText(
        selectedCharacter,
        home.child.characterDisplayName,
        home.child.selectedCharacterId,
      );

      const requestToken = speechRequestTokenRef.current + 1;
      speechRequestTokenRef.current = requestToken;
      setPendingSpeechOccasion(occasion);
      setKidError(null);

      void (async () => {
        try {
          let step = startScriptRun({
            runId,
            generatedAt,
            script,
            context,
          });

          if (speechOwnerKeyRef.current !== requestOwnerKey) {
            return;
          }
          if (speechRequestTokenRef.current !== requestToken) {
            return;
          }
          if (!step) {
            setPendingSpeechOccasion(null);
            return;
          }

          while (step.status === "pending_ai") {
            const pendingStep = step;
            if (pendingStep.runState.lines.length > 0) {
              setActiveSpeechRun(
                buildSpeechRun(
                  runId,
                  occasion,
                  generatedAt,
                  pendingStep.runState.lines,
                  pendingStep.runState.trace,
                ),
              );
            } else {
              setActiveSpeechRun(null);
            }

            const showThinkingBubbleHandle = setTimeout(() => {
              if (speechOwnerKeyRef.current !== requestOwnerKey) {
                return;
              }
              if (speechRequestTokenRef.current !== requestToken) {
                return;
              }
              setActiveSpeechRun(
                buildSpeechRun(
                  runId,
                  occasion,
                  generatedAt,
                  [
                    ...pendingStep.runState.lines,
                    {
                      beatId: `${pendingStep.beatId}:thinking`,
                      text: thinkingLineText,
                      source: "line",
                    },
                  ],
                  pendingStep.runState.trace,
                ),
              );
            }, 300);

            const aiText = await Promise.race([
              generateAiBeatLine({
                familyId,
                prompt: pendingStep.prompt,
                context,
              }).catch(() => null),
              new Promise<null>((resolve) => {
                setTimeout(() => resolve(null), 10000);
              }),
            ]);
            clearTimeout(showThinkingBubbleHandle);

            if (speechOwnerKeyRef.current !== requestOwnerKey) {
              return;
            }
            if (speechRequestTokenRef.current !== requestToken) {
              return;
            }

            step = continueScriptRun(pendingStep.runState, { aiText });
          }

          setPendingSpeechOccasion(null);
          if (step.run.lines.length === 0) {
            setActiveSpeechRun(null);
            return;
          }
          setActiveSpeechRun(step.run);
        } catch (speechError) {
          if (speechRequestTokenRef.current !== requestToken) {
            return;
          }
          if (speechOwnerKeyRef.current !== requestOwnerKey) {
            return;
          }
          setPendingSpeechOccasion(null);
          setActiveSpeechRun(null);
          setKidError(
            speechError instanceof Error
              ? speechError.message
              : "Could not load character lines.",
          );
        }
      })();

      return true;
    },
    [
      activeSpeechRun,
      familyId,
      generateAiBeatLine,
      home,
      kidActiveWorld,
      pendingSpeechOccasion,
      selectedCharacter,
    ],
  );

  useEffect(() => {
    speechRequestTokenRef.current += 1;
    hasRequestedAppOpenRef.current = null;
    setPendingSpeechOccasion(null);
    setActiveSpeechRun(null);
    dismissKidRequestConfirmation();
  }, [childId, dismissKidRequestConfirmation, familyId]);

  useEffect(() => {
    if (!home || !kidActiveWorld) {
      return;
    }
    const requestKey = `${home.child.id}:${familyId}`;
    if (hasRequestedAppOpenRef.current === requestKey) {
      return;
    }
    if (requestSpeechRun("app_open")) {
      hasRequestedAppOpenRef.current = requestKey;
    }
  }, [home, kidActiveWorld, requestSpeechRun]);

  if (!home) {
    return <KidLoadingScreen label="Loading kid mode..." />;
  }

  return (
    <SafeAreaView
      style={styles.kidSafeArea}
      edges={["top", "bottom", "left", "right"]}
    >
      <StatusBar style="light" />
      <View style={styles.kidModeScreen}>
        <View style={styles.kidWorldLayer}>
          {kidActiveWorld ? (
            <GameWorldRenderer
              manifest={kidActiveWorld}
              assets={compiledAssets}
              assetBaseUrl={nativeEnv.gameWorldAssetBaseUrl}
              unlockedIds={kidActiveWorldUnlockedIds}
              parameterValues={kidParameterValues}
              initialPersistentState={kidInitialPersistentState}
              onNavigate={setKidActiveWorldId}
              onRuntimeStateChange={setKidRuntimeState}
              onPersistentStateChange={handlePersistentStateChange}
              immersive
              ambientLines={kidAmbientLines}
              ambientSequenceKey={kidAmbientSequenceKey}
              ambientSequencePending={kidAmbientSequencePending}
              characterMotion={kidCharacterMotion}
              characterDefinition={selectedCharacter}
              onCharacterTap={() => {
                void requestSpeechRun("character_tap");
              }}
              onObjectTap={({ prefabId }) => {
                void requestSpeechRun("prefab_interaction", { prefabId });
              }}
              onAmbientSequenceDone={() => {
                setActiveSpeechRun(null);
              }}
            />
          ) : (
            <KidLoadingScreen label="Loading world..." />
          )}
        </View>

        <View style={[styles.kidUiLayer, styles.pointerEventsBoxNone]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              dismissKidRequestConfirmation();
              setKidShowMapPanel(true);
              setKidShowUiPanel(false);
              setKidShowExitPrompt(false);
              setKidExitPin("");
              setKidError(null);
            }}
            style={[
              styles.kidFloatingButton,
              styles.kidMapButton,
              {
                left: spacing.lg,
                bottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <MapPin size={30} weight="duotone" color="#18314a" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setKidShowUiPanel(true);
              setKidShowMapPanel(false);
            }}
            style={[
              styles.kidFloatingButton,
              styles.kidUiButton,
              {
                right: spacing.lg,
                bottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <Star size={34} weight="duotone" color="#18314a" />
          </Pressable>
        </View>

        <Modal
          visible={kidShowUiPanel}
          transparent
          animationType="fade"
          onRequestClose={closeKidPanels}
        >
          <View style={styles.kidModalRoot}>
            <Pressable
              style={styles.kidModalBackdrop}
              onPress={closeKidPanels}
            />
            <View
              style={[
                styles.kidModalOverlay,
                styles.pointerEventsBoxNone,
                {
                  paddingTop: 0,
                  paddingBottom: insets.bottom,
                },
              ]}
            >
              <View
                style={[
                  styles.kidFullscreenPanel,
                  { backgroundColor: kidPanelSectionColors[kidPanel] },
                ]}
              >
                <View style={styles.kidFullscreenHeader}>
                  <Pressable
                    onPress={() => {
                      setKidShowExitPrompt((current) => !current);
                      setKidExitPin("");
                      setKidError(null);
                      dismissKidRequestConfirmation();
                    }}
                    style={styles.kidHeaderButton}
                  >
                    <Text style={styles.kidHeaderButtonLabel}>Parent mode</Text>
                  </Pressable>
                  <Pressable
                    onPress={closeKidPanels}
                    style={[styles.kidHeaderButton, styles.kidCloseButton]}
                  >
                    <Text style={styles.kidCloseButtonLabel}>Close</Text>
                  </Pressable>
                </View>

                <View style={styles.kidFullscreenBody}>
                  <ScrollView
                    contentContainerStyle={styles.kidFullscreenContent}
                  >
                    {kidShowExitPrompt ? (
                      <Surface tone="sand">
                        <SectionHeading
                          title="Parent mode"
                          caption="Leave kid mode or switch children."
                        />
                        <KidLabeledInput
                          value={kidExitPin}
                          onChangeText={setKidExitPin}
                          placeholder="PIN"
                          secureTextEntry
                        />
                        {kidError ? (
                          <Text style={styles.kidErrorText}>{kidError}</Text>
                        ) : null}
                        <View style={styles.kidActionRow}>
                          <AppButton
                            label="Unlock"
                            onPress={() => {
                              void (async () => {
                                const ok = await verifyParentPin({
                                  familyId,
                                  pin: kidExitPin,
                                });
                                if (!ok) {
                                  setKidError("PIN did not match.");
                                  return;
                                }
                                closeKidPanels();
                                onExit();
                              })();
                            }}
                          />
                          <AppButton
                            label="Cancel"
                            tone="ghost"
                            onPress={() => {
                              setKidShowExitPrompt(false);
                              setKidExitPin("");
                              setKidError(null);
                            }}
                          />
                        </View>
                      </Surface>
                    ) : null}

                    {kidPanel === "actions" ? (
                      <View style={styles.kidPanelSection}>
                        <Text style={styles.kidPanelTitle}>Actions</Text>
                        <View style={styles.kidPanelList}>
                          {home.availableActions.length ? (
                            home.availableActions.map((action) => (
                              <Surface
                                key={action.id}
                                tone={
                                  action.availability.allowed ? "paper" : "sand"
                                }
                              >
                                <View style={styles.kidInlineCardRow}>
                                  <View style={styles.kidInlineCardMeta}>
                                    <Text style={styles.kidInlineCardTitle}>
                                      {action.name}
                                    </Text>
                                    <Text style={styles.kidInlineCardValue}>
                                      {kidFormatPointAmount(
                                        home,
                                        action.pointTypeId,
                                        action.pointsAwarded,
                                        { showPlus: true },
                                      )}
                                    </Text>
                                  </View>
                                  <Pressable
                                    accessibilityRole="button"
                                    disabled={!action.availability.allowed}
                                    onPress={() => {
                                      setKidRequestError(null);
                                      setKidPendingRequest({
                                        kind: "action",
                                        actionDefinitionId: action.id,
                                        actionName: action.name,
                                      });
                                    }}
                                    style={[
                                      styles.kidInlineCardButton,
                                      action.availability.allowed
                                        ? styles.kidInlineCardButtonReady
                                        : styles.kidInlineCardButtonDisabled,
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.kidInlineCardButtonLabel,
                                        action.availability.allowed
                                          ? null
                                          : styles.kidInlineCardButtonLabelDisabled,
                                      ]}
                                    >
                                      {action.availability.allowed
                                        ? "Done"
                                        : "Wait"}
                                    </Text>
                                  </Pressable>
                                </View>
                              </Surface>
                            ))
                          ) : (
                            <Text style={styles.kidEmptyStateText}>
                              No actions right now.
                            </Text>
                          )}
                        </View>
                      </View>
                    ) : null}

                    {kidPanel === "points" ? (
                      <View style={styles.kidPanelSection}>
                        <Text style={styles.kidPanelTitle}>Points</Text>
                        <View style={styles.kidBalanceList}>
                          {kidPointBalances.length ? (
                            kidPointBalances.map((balance) => (
                              <View
                                key={balance.pointTypeId}
                                style={styles.kidBalanceCard}
                              >
                                <Text style={styles.kidBalanceCardLabel}>
                                  {balance.pointTypeName}
                                </Text>
                                <Text style={styles.kidBalanceCardValue}>
                                  {balance.value}
                                </Text>
                              </View>
                            ))
                          ) : (
                            <Text style={styles.kidEmptyStateText}>
                              No points yet.
                            </Text>
                          )}
                        </View>
                      </View>
                    ) : null}

                    {kidPanel === "quests" ? (
                      <View
                        style={[
                          styles.kidPanelSection,
                          styles.kidQuestPanelSection,
                        ]}
                      >
                        <Text style={styles.kidPanelTitle}>Quests</Text>
                        <View
                          style={styles.kidQuestRail}
                          onLayout={(event) => {
                            const height = event.nativeEvent.layout.height;
                            setKidQuestRailHeight((current) =>
                              current === height ? current : height,
                            );
                          }}
                        >
                          {kidActiveQuests.length ? (
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.kidQuestRailContent}
                            >
                              {kidActiveQuests.map((quest) => (
                                <ImageBackground
                                  key={quest.key}
                                  source={kidQuestScrollImage}
                                  resizeMode="cover"
                                  style={[
                                    styles.kidQuestCard,
                                    kidQuestRailHeight !== null
                                      ? {
                                          height: kidQuestRailHeight,
                                          width:
                                            kidQuestRailHeight *
                                            kidQuestScrollAspectRatio,
                                        }
                                      : null,
                                  ]}
                                  imageStyle={styles.kidQuestCardImage}
                                >
                                  <View style={styles.kidQuestMeta}>
                                    <Text style={styles.kidQuestTitle}>
                                      {quest.questName}
                                    </Text>
                                    <Text style={styles.kidQuestDetail}>
                                      {quest.challengeText}
                                    </Text>
                                    <Text style={styles.kidQuestProgress}>
                                      {quest.progressLabel}
                                    </Text>
                                    {quest.rewardLabel ? (
                                      <Text style={styles.kidQuestReward}>
                                        Prize: {quest.rewardLabel}
                                      </Text>
                                    ) : null}
                                  </View>
                                </ImageBackground>
                              ))}
                            </ScrollView>
                          ) : (
                            <Text style={styles.kidEmptyStateText}>
                              No quests right now.
                            </Text>
                          )}
                        </View>
                      </View>
                    ) : null}

                    {kidPanel === "tickets" ? (
                      <View style={styles.kidPanelSection}>
                        <Text style={styles.kidPanelTitle}>Tickets</Text>
                        <View style={styles.kidPanelList}>
                          {home.ticketCatalog.length ? (
                            home.ticketCatalog.map((ticket, ticketIndex) => {
                              const canRequest =
                                ticket.affordable &&
                                ticket.availability.allowed;

                              return (
                                <KidTicketCard
                                  key={ticket.id}
                                  name={ticket.name}
                                  cost={kidFormatPointAmount(
                                    home,
                                    ticket.pointTypeId,
                                    ticket.costPoints,
                                  )}
                                  canRequest={canRequest}
                                  affordable={ticket.affordable}
                                  pointsNeededToEarn={Math.max(
                                    0,
                                    ticket.costPoints -
                                      (home.balances[ticket.pointTypeId] ?? 0),
                                  )}
                                  pointTypeName={kidGetPointTypeLabel(
                                    home,
                                    ticket.pointTypeId,
                                  )}
                                  colorIndex={ticketIndex}
                                  ticketNumber={ticketIndex + 1}
                                  onPress={() => {
                                    setKidRequestError(null);
                                    setKidPendingRequest({
                                      kind: "ticket",
                                      ticketDefinitionId: ticket.id,
                                      ticketName: ticket.name,
                                    });
                                  }}
                                />
                              );
                            })
                          ) : (
                            <Text style={styles.kidEmptyStateText}>
                              No tickets right now.
                            </Text>
                          )}
                        </View>
                      </View>
                    ) : null}
                  </ScrollView>

                  <KidBottomNav
                    value={kidPanel}
                    onChange={setKidPanel}
                    backgroundColor={kidPanelSectionColors[kidPanel]}
                  />
                </View>

                {kidPendingRequest ? (
                  <View style={styles.kidInlineConfirmRoot}>
                    <Pressable
                      style={styles.kidInlineConfirmBackdrop}
                      onPress={dismissKidRequestConfirmation}
                    />
                    <View style={styles.kidInlineConfirmCardWrap}>
                      <View style={styles.kidInlineConfirmCard}>
                        <Surface tone="paper">
                          <Text style={styles.kidConfirmPrompt}>
                            {kidGetRequestPrompt(kidPendingRequest)}
                          </Text>
                          {kidRequestError ? (
                            <Text style={styles.kidErrorText}>
                              {kidRequestError}
                            </Text>
                          ) : null}
                          <View style={styles.kidConfirmActionRow}>
                            <Pressable
                              accessibilityRole="button"
                              disabled={kidSubmittingRequest}
                              onPress={dismissKidRequestConfirmation}
                              style={[
                                styles.kidConfirmButton,
                                styles.kidConfirmButtonSecondary,
                              ]}
                            >
                              <Text
                                style={styles.kidConfirmButtonSecondaryLabel}
                              >
                                No
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              disabled={kidSubmittingRequest}
                              onPress={confirmKidRequest}
                              style={[
                                styles.kidConfirmButton,
                                styles.kidConfirmButtonPrimary,
                                kidSubmittingRequest
                                  ? styles.kidConfirmButtonDisabled
                                  : null,
                              ]}
                            >
                              <Text style={styles.kidConfirmButtonPrimaryLabel}>
                                Yes
                              </Text>
                            </Pressable>
                          </View>
                        </Surface>
                      </View>
                    </View>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={kidShowMapPanel}
          transparent
          animationType="fade"
          onRequestClose={closeKidPanels}
        >
          <View style={styles.kidModalRoot}>
            <Pressable
              style={styles.kidModalBackdrop}
              onPress={closeKidPanels}
            />
            <View
              style={[
                styles.kidModalOverlay,
                styles.pointerEventsBoxNone,
                {
                  paddingTop: insets.top,
                  paddingBottom: insets.bottom,
                },
              ]}
            >
              <View style={styles.kidFullscreenPanel}>
                <View style={styles.kidFullscreenHeader}>
                  <View style={styles.kidMapHeaderText}>
                    <Text style={styles.kidMapHeaderTitle}>Map</Text>
                  </View>
                  <Pressable
                    onPress={closeKidPanels}
                    style={[styles.kidHeaderButton, styles.kidCloseButton]}
                  >
                    <Text style={styles.kidCloseButtonLabel}>Close</Text>
                  </Pressable>
                </View>

                <ScrollView contentContainerStyle={styles.kidFullscreenContent}>
                  <Surface tone="sky">
                    <SectionHeading
                      title="World map"
                      caption={
                        kidActiveWorld
                          ? `${kidActiveWorld.name} is active now.`
                          : "Choose a world."
                      }
                    />
                    {worldMap && kidActiveWorld ? (
                      <WorldMap
                        map={worldMap}
                        activeWorldId={kidActiveWorld.id}
                        onSelectWorld={(worldId) => {
                          setKidActiveWorldId(worldId);
                          closeKidPanels();
                        }}
                      />
                    ) : (
                      <Text style={styles.kidListSubtitle}>
                        No map is ready yet.
                      </Text>
                    )}
                  </Surface>
                </ScrollView>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

export function KidModeShell({
  familyId,
  childId,
  onExit,
}: {
  familyId: string;
  childId: string;
  onExit: () => void;
}) {
  return (
    <KidModeShellSession
      key={`${familyId}:${childId}`}
      familyId={familyId}
      childId={childId}
      onExit={onExit}
    />
  );
}

const styles = StyleSheet.create({
  kidSafeArea: {
    flex: 1,
    backgroundColor: "#18314a",
  },
  kidLoadingScreen: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.lg,
  },
  kidModeScreen: {
    flex: 1,
    backgroundColor: "#18314a",
  },
  kidWorldLayer: {
    flex: 1,
    backgroundColor: "#18314a",
  },
  kidUiLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
  pointerEventsBoxNone: {
    pointerEvents: "box-none",
  },
  kidFloatingButton: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 999,
    backgroundColor: "#ffe27a",
    borderWidth: 2,
    borderColor: "#18314a",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    boxShadow: "0px 12px 20px rgba(32, 48, 66, 0.12)",
    elevation: 5,
  },
  kidMapButton: {
    backgroundColor: "#b7ebff",
    borderWidth: 0,
  },
  kidUiButton: {
    borderRadius: 999,
    borderWidth: 0,
  },
  kidFloatingButtonIcon: {
    color: "#18314a",
    fontSize: 32,
    lineHeight: 32,
    fontWeight: "800",
  },
  kidFloatingButtonLabel: {
    color: "#18314a",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  kidModalRoot: {
    flex: 1,
  },
  kidModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 27, 41, 0.36)",
  },
  kidModalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "stretch",
  },
  kidFullscreenPanel: {
    flex: 1,
    backgroundColor: "#fff7e8",
  },
  kidFullscreenHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 0,
    borderBottomColor: "transparent",
  },
  kidHeaderButton: {
    borderRadius: radii.pill,
    backgroundColor: "#f2e6cf",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
    justifyContent: "center",
  },
  kidHeaderButtonLabel: {
    color: "#18314a",
    fontSize: 16,
    fontWeight: "800",
  },
  kidFullscreenBody: {
    flex: 1,
  },
  kidFullscreenContent: {
    flexGrow: 1,
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  kidInlineConfirmRoot: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    zIndex: 20,
  },
  kidInlineConfirmBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 27, 41, 0.36)",
  },
  kidInlineConfirmCardWrap: {
    paddingHorizontal: spacing.lg,
    alignItems: "center",
  },
  kidInlineConfirmCard: {
    maxWidth: 420,
  },
  kidCloseButton: {
    backgroundColor: colors.ink,
    minHeight: 0,
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingVertical: spacing.sm,
  },
  kidCloseButtonLabel: {
    color: colors.paperStrong,
    fontSize: 22,
    fontWeight: "800",
  },
  kidMapHeaderText: {
    flex: 1,
  },
  kidMapHeaderTitle: {
    color: "#18314a",
    fontSize: 34,
    fontWeight: "800",
  },
  kidInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.paperStrong,
    color: colors.ink,
    minHeight: 52,
    fontSize: 18,
  },
  kidErrorText: {
    color: colors.danger,
    fontWeight: "700",
    fontSize: 16,
  },
  kidConfirmPrompt: {
    color: colors.ink,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    textAlign: "center",
  },
  kidConfirmActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    alignSelf: "center",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  kidConfirmButton: {
    minHeight: 64,
    minWidth: 120,
    borderRadius: radii.pill,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
  },
  kidConfirmButtonPrimary: {
    backgroundColor: colors.sun,
  },
  kidConfirmButtonSecondary: {
    backgroundColor: "#f2e6cf",
  },
  kidConfirmButtonDisabled: {
    opacity: 0.6,
  },
  kidConfirmButtonPrimaryLabel: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: "800",
  },
  kidConfirmButtonSecondaryLabel: {
    color: colors.inkSoft,
    fontSize: 20,
    fontWeight: "800",
  },
  kidActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  kidPanelSection: {
    padding: spacing.lg,
    borderRadius: 28,
    gap: spacing.md,
  },
  kidQuestPanelSection: {
    flex: 1,
  },
  kidPanelTitle: {
    color: colors.ink,
    fontSize: 50,
    lineHeight: 54,
    fontWeight: "900",
    letterSpacing: -0.8,
  },
  kidPanelList: {
    gap: spacing.md,
  },
  kidQuestSection: {
    gap: spacing.sm,
  },
  kidQuestSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  kidQuestSectionTitle: {
    color: colors.inkSoft,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  kidQuestSectionCountBadge: {
    minWidth: 36,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
  },
  kidQuestSectionCountLabel: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "900",
  },
  kidQuestSummaryRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  kidQuestSummaryCard: {
    minWidth: 112,
    flexGrow: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 4,
  },
  kidQuestSummaryLabel: {
    color: colors.inkSoft,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "700",
  },
  kidQuestSummaryValue: {
    color: colors.ink,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  kidQuestSummaryDetail: {
    color: colors.inkSoft,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "700",
  },
  kidInlineCardRow: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "center",
    justifyContent: "space-between",
  },
  kidInlineCardMeta: {
    gap: 4,
    flex: 1,
  },
  kidInlineCardTitle: {
    color: colors.ink,
    fontWeight: "800",
    fontSize: 40,
    lineHeight: 44,
  },
  kidInlineCardValue: {
    color: colors.inkSoft,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "700",
  },
  kidInlineCardButton: {
    minWidth: 132,
    minHeight: 72,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
    alignItems: "center",
  },
  kidInlineCardButtonReady: {
    backgroundColor: colors.sun,
  },
  kidInlineCardButtonDisabled: {
    backgroundColor: "#f2e6cf",
  },
  kidInlineCardButtonLabel: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "800",
  },
  kidInlineCardButtonLabelDisabled: {
    color: colors.inkSoft,
  },
  kidBalanceList: {
    gap: spacing.md,
  },
  kidBalanceCard: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.sm,
  },
  kidBalanceCardLabel: {
    color: colors.inkSoft,
    fontSize: 28,
    fontWeight: "700",
  },
  kidBalanceCardValue: {
    color: colors.ink,
    fontSize: 56,
    lineHeight: 60,
    fontWeight: "900",
    letterSpacing: -1,
  },
  kidQuestCard: {
    alignSelf: "center",
    justifyContent: "center",
    aspectRatio: kidQuestScrollAspectRatio,
    flexShrink: 0,
    paddingHorizontal: spacing.xl + spacing.sm,
    paddingVertical: spacing.xl + spacing.md,
  },
  kidQuestCardImage: {
    resizeMode: "cover",
  },
  kidQuestRail: {
    width: "100%",
    flex: 1,
    justifyContent: "center",
  },
  kidQuestRailContent: {
    paddingHorizontal: spacing.sm,
    gap: spacing.md * 3,
    alignItems: "center",
  },
  kidQuestBadgeRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  kidQuestStateBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    backgroundColor: colors.sky,
    borderWidth: 1,
    borderColor: colors.line,
  },
  kidQuestStateBadgeLabel: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: "800",
  },
  kidQuestMeta: {
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
  },
  kidQuestTitle: {
    color: colors.ink,
    fontSize: 38,
    lineHeight: 42,
    fontWeight: "800",
    textAlign: "center",
  },
  kidQuestProgress: {
    color: colors.inkSoft,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "700",
    textAlign: "center",
  },
  kidQuestReward: {
    color: colors.inkSoft,
    fontSize: 23,
    lineHeight: 28,
    fontWeight: "800",
    textAlign: "center",
  },
  kidQuestDetail: {
    color: colors.inkSoft,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    textAlign: "center",
  },
  kidEmptyStateText: {
    color: colors.inkSoft,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
  },
  kidListSubtitle: {
    color: colors.inkSoft,
    fontSize: 18,
    lineHeight: 24,
  },
});

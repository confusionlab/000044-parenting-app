"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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

import {
  colors,
  radii,
  spacing,
  typography,
} from "@repo/design-tokens";
import { api } from "@repo/convex";
import {
  getCharacterDefinition,
  getCompiledAssets,
  getExposedWorldParameters,
  getInitialWorldForScope,
  getPrimaryCharacterDefinition,
  getPrimaryMapWorlds,
  getPrimaryWorldMap,
} from "@repo/game-world-content";
import type { ParameterValue } from "@repo/game-world-schema";
import type { WorldPersistentState, WorldRuntimeState } from "@repo/game-world-runtime";
import {
  GameWorldRenderer,
  WorldMap,
  type CharacterJumpMotionConfig,
} from "@repo/game-world-renderer-react";
import { AppButton, Pill, SectionHeading, Surface } from "@repo/ui-native";

import { getNativeEnvStatus } from "../../lib/env";
import { KidBottomNav, type KidPanel } from "./kid-bottom-nav";
import { useKidWorldCues } from "./use-kid-world-cues";
import { useKidWorldPersistence } from "./use-kid-world-persistence";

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

type ScriptOccasion = "app_open" | "character_tap" | "prefab_interaction";

type SpeechRun = {
  runId: string;
  occasion: ScriptOccasion;
  status: "completed";
  generatedAt: string;
  lines: Array<{
    beatId: string;
    text: string;
    source: "line" | "ai_line";
  }>;
};

function kidFormatTimestamp(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function kidGetPointTypeLabel(
  home: { pointTypes: Array<{ id: string; name: string }> },
  pointTypeId: string,
) {
  return (
    home.pointTypes.find((pointType) => pointType.id === pointTypeId)?.name ??
    pointTypeId
  );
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
    (entries ?? [])
      .map((entry) => [entry.parameterKey, entry.value]),
  );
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
  const resolveOccasionRun = useAction(api.characterNode.resolveOccasionRun);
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
  const [kidError, setKidError] = useState<string | null>(null);
  const [kidRuntimeState, setKidRuntimeState] =
    useState<WorldRuntimeState | null>(null);
  const [activeSpeechRun, setActiveSpeechRun] = useState<SpeechRun | null>(null);
  const [latestSpeechRun, setLatestSpeechRun] = useState<SpeechRun | null>(null);
  const [pendingSpeechOccasion, setPendingSpeechOccasion] =
    useState<ScriptOccasion | null>(null);
  const speechRequestTokenRef = useRef(0);
  const speechOwnerKeyRef = useRef(`${familyId}:${childId}`);
  const speechOwnerKey = `${familyId}:${childId}`;
  speechOwnerKeyRef.current = speechOwnerKey;
  const hasRequestedAppOpenRef = useRef<string | null>(null);
  const worldMap = useMemo(() => getPrimaryWorldMap(), []);
  const availableWorlds = useMemo(
    () => getPrimaryMapWorlds(),
    [],
  );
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
    const defaultWorldId =
      personalWorld?.id ?? availableWorlds[0]?.id ?? null;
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
    setKidActiveWorldId(
      personalWorld?.id ?? availableWorlds[0]?.id ?? null,
    );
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
            (parameterValue): parameterValue is typeof parameterValue & {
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
  const kidParameterValues = useMemo(
    () => {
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
    },
    [childId, familyId, mediaUrlMap, worldParameterValues],
  );
  const kidAmbientLines = useMemo(
    () => activeSpeechRun?.lines.map((line) => line.text) ?? emptyAmbientLines,
    [activeSpeechRun],
  );

  const closeKidPanels = useCallback(() => {
    setKidShowUiPanel(false);
    setKidShowMapPanel(false);
    setKidShowExitPrompt(false);
    setKidExitPin("");
    setKidError(null);
  }, []);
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

      const requestToken = speechRequestTokenRef.current + 1;
      speechRequestTokenRef.current = requestToken;
      setPendingSpeechOccasion(occasion);

      void (async () => {
        try {
          const run = (await resolveOccasionRun({
            familyId,
            childId,
            occasion,
            worldId: kidActiveWorld.id,
            prefabId: options?.prefabId ?? undefined,
          })) as SpeechRun | null;
          if (speechOwnerKeyRef.current !== requestOwnerKey) {
            return;
          }
          if (speechRequestTokenRef.current !== requestToken) {
            return;
          }
          setPendingSpeechOccasion(null);
          if (!run || run.lines.length === 0) {
            return;
          }
          setActiveSpeechRun(run);
          setLatestSpeechRun(run);
        } catch (speechError) {
          if (speechRequestTokenRef.current !== requestToken) {
            return;
          }
          if (speechOwnerKeyRef.current !== requestOwnerKey) {
            return;
          }
          setPendingSpeechOccasion(null);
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
      childId,
      familyId,
      home,
      kidActiveWorld,
      pendingSpeechOccasion,
      resolveOccasionRun,
    ],
  );

  useEffect(() => {
    speechRequestTokenRef.current += 1;
    hasRequestedAppOpenRef.current = null;
    setPendingSpeechOccasion(null);
    setActiveSpeechRun(null);
    setLatestSpeechRun(null);
  }, [familyId, childId]);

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
            <Text style={styles.kidFloatingButtonIcon}>#</Text>
            <Text style={styles.kidFloatingButtonLabel}>Map</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setKidShowUiPanel(true);
              setKidShowMapPanel(false);
            }}
            style={[
              styles.kidFloatingButton,
              {
                right: spacing.lg,
                bottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <Text style={styles.kidFloatingButtonIcon}>+</Text>
            <Text style={styles.kidFloatingButtonLabel}>UI</Text>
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
                  paddingTop: insets.top,
                  paddingBottom: insets.bottom,
                },
              ]}
            >
              <View style={styles.kidFullscreenPanel}>
                <View style={styles.kidFullscreenHeader}>
                  <Pressable
                    onPress={closeKidPanels}
                    style={styles.kidHeaderButton}
                  >
                    <Text style={styles.kidHeaderButtonLabel}>Close</Text>
                  </Pressable>
                  <View style={styles.kidFullscreenHeaderText}>
                    <Text style={styles.kidHeaderEyebrow}>
                      {home.child.avatarEmoji} {home.child.name}
                    </Text>
                    <Text style={styles.kidFullscreenTitle}>Kid UI</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setKidShowExitPrompt((current) => !current);
                      setKidExitPin("");
                      setKidError(null);
                    }}
                    style={[styles.kidHeaderButton, styles.kidExitButton]}
                  >
                    <Text style={styles.kidExitButtonLabel}>Parent exit</Text>
                  </Pressable>
                </View>

                <View style={styles.kidFullscreenBody}>
                  <ScrollView
                    contentContainerStyle={styles.kidFullscreenContent}
                  >
                    {kidShowExitPrompt ? (
                      <Surface tone="sand">
                        <SectionHeading
                          title="Parent exit"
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
                      <Surface tone="grass">
                        <SectionHeading
                          title="Actions"
                          caption="Ask for credit on real-life wins."
                        />
                        <View style={styles.kidCardGrid}>
                          {home.availableActions.map((action) => (
                            <Surface
                              key={action.id}
                              tone={
                                action.availability.allowed ? "paper" : "sand"
                              }
                            >
                              <SectionHeading
                                title={action.name}
                                caption={`+${action.pointsAwarded} pts`}
                              />
                              <Text style={styles.kidListSubtitle}>
                                {action.availability.allowed
                                  ? "Ask for credit"
                                  : "Wait until the limit resets"}
                              </Text>
                              <AppButton
                                label={
                                  action.availability.allowed
                                    ? "Ask parent"
                                    : "Wait"
                                }
                                tone={
                                  action.availability.allowed
                                    ? "secondary"
                                    : "ghost"
                                }
                                onPress={() =>
                                  submitActionRequest({
                                    familyId,
                                    childId,
                                    actionDefinitionId: action.id,
                                  })
                                }
                              />
                            </Surface>
                          ))}
                        </View>
                      </Surface>
                    ) : null}

                    {kidPanel === "points" ? (
                      <Surface tone="paper">
                        <SectionHeading
                          title="Points"
                          caption="Balances and recent wins."
                        />
                        <View style={styles.kidSectionStack}>
                          <View style={styles.kidBadgeRow}>
                            {Object.entries(home.balances).map(
                              ([pointTypeId, value]) => (
                                <Pill
                                  key={pointTypeId}
                                  text={`${kidGetPointTypeLabel(home, pointTypeId)}: ${value}`}
                                />
                              ),
                            )}
                          </View>
                          <Text style={styles.kidListSubtitle}>
                            Recent activity
                          </Text>
                          <View style={styles.kidBadgeRow}>
                            {home.recentActivity.map((entry) => (
                              <Pill key={entry.id} text={entry.title} />
                            ))}
                          </View>
                          {latestSpeechRun ? (
                            <View style={styles.kidMessageBlock}>
                              <Text style={styles.kidListSubtitle}>
                                {selectedCharacter?.name ?? "Character"} •{" "}
                                {kidFormatTimestamp(latestSpeechRun.generatedAt)}
                              </Text>
                              {latestSpeechRun.lines.map((line) => (
                                <Text
                                  key={line.beatId}
                                  style={styles.kidMessageLine}
                                >
                                  {line.text}
                                </Text>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      </Surface>
                    ) : null}

                    {kidPanel === "quests" ? (
                      <Surface tone="paper">
                        <SectionHeading
                          title="Quests"
                          caption="Current adventures in progress."
                        />
                        <View style={styles.kidList}>
                          {home.activeQuests.map((quest) => (
                            <View
                              key={`${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questDefinitionId}`}
                              style={styles.kidListRow}
                            >
                              <View style={styles.kidListMeta}>
                                <Text style={styles.kidListTitle}>
                                  {quest.questName}
                                </Text>
                                <Text style={styles.kidListSubtitle}>
                                  {quest.progressLabel}
                                </Text>
                              </View>
                              <Pill text={quest.scale} />
                            </View>
                          ))}
                        </View>
                      </Surface>
                    ) : null}

                    {kidPanel === "tickets" ? (
                      <Surface tone="paper">
                        <SectionHeading
                          title="Tickets"
                          caption="Things you can ask for with points."
                        />
                        <View style={styles.kidCardGrid}>
                          {home.ticketCatalog.map((ticket) => (
                            <Surface
                              key={ticket.id}
                              tone={ticket.affordable ? "sand" : "paper"}
                            >
                              <SectionHeading
                                title={ticket.name}
                                caption={`${ticket.costPoints} pts`}
                              />
                              <Text style={styles.kidListSubtitle}>
                                {ticket.affordable
                                  ? "Can ask now"
                                  : "Not enough points yet"}
                              </Text>
                              <AppButton
                                label={
                                  ticket.affordable ? "Ask parent" : "Locked"
                                }
                                tone={ticket.affordable ? "secondary" : "ghost"}
                                onPress={() =>
                                  requestTicketPurchase({
                                    familyId,
                                    childId,
                                    ticketDefinitionId: ticket.id,
                                  })
                                }
                              />
                            </Surface>
                          ))}
                        </View>
                      </Surface>
                    ) : null}
                  </ScrollView>

                  <KidBottomNav value={kidPanel} onChange={setKidPanel} />
                </View>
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
                  <Pressable
                    onPress={closeKidPanels}
                    style={styles.kidHeaderButton}
                  >
                    <Text style={styles.kidHeaderButtonLabel}>Close</Text>
                  </Pressable>
                  <View style={styles.kidFullscreenHeaderText}>
                    <Text style={styles.kidHeaderEyebrow}>
                      {home.child.avatarEmoji} {home.child.name}
                    </Text>
                    <Text style={styles.kidFullscreenTitle}>Map</Text>
                  </View>
                  <View style={styles.kidHeaderSpacer} />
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
    width: 88,
    height: 88,
    borderRadius: 28,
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
  },
  kidFloatingButtonIcon: {
    color: "#18314a",
    fontSize: 28,
    lineHeight: 28,
    fontWeight: "800",
  },
  kidFloatingButtonLabel: {
    color: "#18314a",
    fontSize: typography.small.fontSize,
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
    borderBottomWidth: 1,
    borderBottomColor: "#eadfc9",
  },
  kidHeaderButton: {
    borderRadius: radii.pill,
    backgroundColor: "#f2e6cf",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  kidHeaderButtonLabel: {
    color: "#18314a",
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  kidHeaderEyebrow: {
    color: "#7a6948",
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  kidFullscreenHeaderText: {
    flex: 1,
    gap: 2,
  },
  kidFullscreenTitle: {
    color: "#18314a",
    fontSize: 28,
    fontWeight: "800",
  },
  kidFullscreenBody: {
    flex: 1,
  },
  kidFullscreenContent: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  kidExitButton: {
    backgroundColor: colors.ink,
  },
  kidExitButtonLabel: {
    color: colors.paperStrong,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  kidHeaderSpacer: {
    width: 92,
  },
  kidInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.paperStrong,
    color: colors.ink,
    minHeight: 48,
  },
  kidErrorText: {
    color: colors.danger,
    fontWeight: "700",
  },
  kidActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  kidCardGrid: {
    gap: spacing.md,
  },
  kidSectionStack: {
    gap: spacing.md,
  },
  kidBadgeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  kidMessageBlock: {
    gap: spacing.sm,
  },
  kidMessageLine: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    lineHeight: 22,
    fontWeight: "600",
  },
  kidList: {
    gap: spacing.sm,
  },
  kidListRow: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  kidListMeta: {
    gap: 2,
    flex: 1,
  },
  kidListTitle: {
    color: colors.ink,
    fontWeight: "700",
    fontSize: typography.body.fontSize,
  },
  kidListSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
  },
});

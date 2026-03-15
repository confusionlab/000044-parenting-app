"use client";

import {
  ClerkLoaded,
  ClerkLoading,
  SignedIn,
  SignedOut,
  useClerk,
  useSSO,
} from "@clerk/clerk-expo";
import { useMutation, useQuery } from "convex/react";
import * as Linking from "expo-linking";
import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import {
  Dimensions,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import DragList, { type DragListRenderItemInfo } from "react-native-draglist";
import { ScreenStack, ScreenStackItem } from "react-native-screens";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, radii, shadows, spacing, typography } from "@repo/design-tokens";
import { api } from "@repo/convex";
import type {
  ActionDefinition,
  CatalogCategory,
  PointType,
  Quest,
  ResolvedPrivateImageMedia,
  TicketDefinition,
} from "@repo/domain";
import {
  getCharacterDefinitions,
  getExposedWorldParameters,
  getUnlockDefinitions,
} from "@repo/game-world-content";
import type { ParameterValue } from "@repo/game-world-schema";
import { AppButton, Pill, SectionHeading, Surface } from "@repo/ui-native";

import { KidModeShell } from "./kid-mode/kid-mode-shell";
import { ParentAddScreen } from "./parent-add-screen";
import { ParentScreenHeader, ParentScreenInset, parentScreenHorizontalPadding } from "./parent-screen-layout";
import { SegmentedPager, type SegmentedPagerTab } from "./segmented-pager";

type ParentSection = "dashboard" | "approvals" | "history" | "config" | "family";
type ShellModeState = { kind: "parent" } | { kind: "kid"; childId: string };

const parentSections: ParentSection[] = ["dashboard", "approvals", "history", "config", "family"];
const shellModeStorageKey = "native-shell-mode";
const parentBottomNavBaseHeight = 58;
const pointIconOptions: Array<{ value: PointType["icon"]; label: string }> = [
  { value: "star", label: "Star" },
  { value: "leaf", label: "Leaf" },
  { value: "heart", label: "Heart" },
  { value: "spark", label: "Spark" },
  { value: "moon", label: "Moon" },
  { value: "sun", label: "Sun" },
  { value: "book", label: "Book" },
];
const questScopeOptions = [
  { value: "child", label: "Child" },
  { value: "family_shared", label: "Family" },
] as const;
const questTemplateOptions: Array<{ value: Quest["templateType"]; label: string }> = [
  { value: "action_count", label: "Action count" },
  { value: "point_total_by_type", label: "Point total" },
  { value: "streak_by_action", label: "Action streak" },
  { value: "timeboxed_action_count", label: "Timed action count" },
  { value: "timeboxed_point_total", label: "Timed point total" },
  { value: "co_action_count", label: "Co-action count" },
  { value: "co_streak_by_action", label: "Co-action streak" },
];
const rateLimitUnitOptions = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const;
const characterDefinitions = getCharacterDefinitions();
const characterDefinitionById = new Map(
  characterDefinitions.map((character) => [character.id, character]),
);
const characterOptions = characterDefinitions.map((character) => ({
  value: character.id,
  label: character.name,
}));
const exposedWorldParameters = getExposedWorldParameters();
const unlockDefinitions = getUnlockDefinitions();
const unlockNameById = new Map(
  unlockDefinitions.map((unlock) => [unlock.id, unlock.name] as const),
);

function getWorldParameterFieldKey(
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
  parameterKey: string,
) {
  return `${ownerScopeType}:${ownerScopeId}:${parameterKey}`;
}

function imageLabelForMedia(media: ResolvedPrivateImageMedia) {
  return `${media.filename} (${Math.max(1, Math.round(media.sizeBytes / 1024))} KB)`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function coercePositiveInt(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function coerceStringOrEmpty(value: unknown) {
  return typeof value === "string" ? value : "";
}

function coerceNullableId(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : "none";
}

type CatalogListRow<TItem> =
  | { kind: "bucket"; id: string; label: string }
  | { kind: "category"; id: string; category: CatalogCategory }
  | { kind: "item"; id: string; item: TItem; trailingText: string };

function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number) {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) {
    return items;
  }
  next.splice(toIndex, 0, moved);
  return next;
}

function buildCatalogRows<TItem extends { id: string; categoryId: string | null; sortOrder: number }>(
  categories: CatalogCategory[],
  items: TItem[],
  formatTrailingText: (item: TItem) => string,
): Array<CatalogListRow<TItem>> {
  const rows: Array<CatalogListRow<TItem>> = [];
  const ungroupedItems = items.filter((item) => item.categoryId === null).sort((left, right) => left.sortOrder - right.sortOrder);

  if (ungroupedItems.length > 0) {
    rows.push({ kind: "bucket", id: "bucket-uncategorized", label: "Uncategorized" });
    rows.push(
      ...ungroupedItems.map((item) => ({
        kind: "item" as const,
        id: `item-${item.id}`,
        item,
        trailingText: formatTrailingText(item),
      })),
    );
  }

  for (const category of categories.sort((left, right) => left.sortOrder - right.sortOrder)) {
    rows.push({ kind: "category", id: `category-${category.id}`, category });
    const categoryItems = items
      .filter((item) => item.categoryId === category.id)
      .sort((left, right) => left.sortOrder - right.sortOrder);
    rows.push(
      ...categoryItems.map((item) => ({
        kind: "item" as const,
        id: `item-${item.id}`,
        item,
        trailingText: formatTrailingText(item),
      })),
    );
  }

  if (!rows.length) {
    rows.push({ kind: "bucket", id: "bucket-empty", label: "No categories yet" });
  }

  return rows;
}

function buildReorderEntries<TItem>(rows: Array<CatalogListRow<TItem & { id: string }>>) {
  const entries: Array<{ id: string; sortOrder: number; categoryId?: string }> = [];
  let activeCategoryId: string | undefined;
  let ungroupedSortOrder = 0;
  const categorySortOrder = new Map<string, number>();

  for (const row of rows) {
    if (row.kind === "bucket") {
      activeCategoryId = undefined;
      continue;
    }
    if (row.kind === "category") {
      activeCategoryId = row.category.id;
      categorySortOrder.set(activeCategoryId, 0);
      continue;
    }

    if (!activeCategoryId) {
      entries.push({
        id: row.item.id,
        sortOrder: ungroupedSortOrder,
      });
      ungroupedSortOrder += 1;
      continue;
    }

    const nextSortOrder = categorySortOrder.get(activeCategoryId) ?? 0;
    entries.push({
      id: row.item.id,
      sortOrder: nextSortOrder,
      categoryId: activeCategoryId,
    });
    categorySortOrder.set(activeCategoryId, nextSortOrder + 1);
  }

  return entries;
}

function compareQuestItems(
  left: Pick<Quest, "ownerScopeType" | "ownerScopeId" | "position" | "id">,
  right: Pick<Quest, "ownerScopeType" | "ownerScopeId" | "position" | "id">,
) {
  if (left.ownerScopeType !== right.ownerScopeType) {
    return left.ownerScopeType.localeCompare(right.ownerScopeType);
  }
  if (left.ownerScopeId !== right.ownerScopeId) {
    return left.ownerScopeId.localeCompare(right.ownerScopeId);
  }
  if (left.position !== right.position) {
    return left.position - right.position;
  }
  return left.id.localeCompare(right.id);
}

function parseShellModeState(value: string | null): ShellModeState {
  if (!value) {
    return { kind: "parent" };
  }

  try {
    const parsed = JSON.parse(value) as { kind?: string; childId?: string };
    if (parsed.kind === "kid" && typeof parsed.childId === "string" && parsed.childId.length > 0) {
      return { kind: "kid", childId: parsed.childId };
    }
  } catch {
    // Ignore malformed persisted state and fall back to parent mode.
  }

  return { kind: "parent" };
}

async function readPersistedShellMode() {
  const rawValue = await SecureStore.getItemAsync(shellModeStorageKey);
  return parseShellModeState(rawValue);
}

async function persistShellMode(state: ShellModeState) {
  if (state.kind === "parent") {
    await SecureStore.deleteItemAsync(shellModeStorageKey);
    return;
  }

  await SecureStore.setItemAsync(shellModeStorageKey, JSON.stringify(state));
}

function sumPoints(balanceMap: Record<string, number> | undefined) {
  return Object.values(balanceMap ?? {}).reduce((sum, value) => sum + value, 0);
}

function describeQuestOwnerLabel(
  children: Array<{ id: string; name: string }>,
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
) {
  if (ownerScopeType === "family_shared") {
    return "Family";
  }
  return children.find((child) => child.id === ownerScopeId)?.name ?? "Child";
}

function describeQuestStateLabel(state: Quest["state"]) {
  switch (state) {
    case "active":
      return "Active";
    case "queued":
      return "Queued";
    case "completed":
      return "Completed";
    case "canceled":
      return "Canceled";
  }
}

function describeQuestStateCaption(state: Quest["state"]) {
  switch (state) {
    case "active":
      return "In progress now";
    case "queued":
      return "Already paired";
    case "completed":
      return "Reward granted";
    case "canceled":
      return "Stopped early";
  }
}

function getQuestRewardLabel(unlockDefinitionId: string | null | undefined) {
  if (!unlockDefinitionId) {
    return null;
  }
  return unlockNameById.get(unlockDefinitionId) ?? unlockDefinitionId;
}

function HeaderBar({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.headerBar}>
      <View style={{ gap: 4, flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSubtitle}>{subtitle}</Text>
      </View>
      {action}
    </View>
  );
}

function TabRow<T extends string>({
  value,
  values,
  onChange,
}: {
  value: T;
  values: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabScrollContent}
    >
      <View style={styles.tabRow}>
        {values.map((item) => {
          const active = item === value;
          return (
            <Pressable
              key={item}
              onPress={() => onChange(item)}
              style={[styles.tabButton, active ? styles.tabButtonActive : null]}
            >
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>{item}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function SignInScreen({ signInStrategy }: { signInStrategy: string | null }) {
  const { startSSOFlow } = useSSO();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Surface tone="paper">
          <SectionHeading
            title="Parent sign-in"
            caption="Use the Clerk-backed Confusion Lab account once the native auth strategy is configured."
          />
          <View style={styles.badgeRow}>
            <Pill text={signInStrategy ? `Strategy: ${signInStrategy}` : "Missing sign-in strategy"} />
          </View>
          <Text style={styles.mutedCopy}>
            The app opens a real Clerk SSO flow. Set `EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY` to the strategy your Clerk
            instance uses, such as `oauth_google`.
          </Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <AppButton
            label={pending ? "Opening..." : "Sign in"}
            onPress={async () => {
              if (!signInStrategy) {
                setError("Missing EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY.");
                return;
              }
              setPending(true);
              setError(null);
              try {
                const { createdSessionId, setActive } = await startSSOFlow({
                  strategy: signInStrategy as never,
                  redirectUrl: Linking.createURL("/"),
                });
                if (createdSessionId) {
                  await setActive?.({ session: createdSessionId });
                }
              } catch (signInError) {
                setError(signInError instanceof Error ? signInError.message : "Sign-in failed.");
              } finally {
                setPending(false);
              }
            }}
          />
        </Surface>
      </ScrollView>
    </SafeAreaView>
  );
}

function BootstrapFamilyScreen() {
  const bootstrapFamily = useMutation(api.families.bootstrapFamily);
  const [familyName, setFamilyName] = useState("Moon House");
  const [timezone, setTimezone] = useState("America/Los_Angeles");
  const [pin, setPin] = useState("1234");
  const [ownerName, setOwnerName] = useState("Parent");
  const [children, setChildren] = useState("Luna");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Surface tone="paper">
      <SectionHeading title="Start a family" caption="This seeds the live backend and first draft config." />
      <LabeledInput value={familyName} onChangeText={setFamilyName} placeholder="Family name" />
      <LabeledInput value={ownerName} onChangeText={setOwnerName} placeholder="Your name" />
      <LabeledInput value={timezone} onChangeText={setTimezone} placeholder="Timezone" />
      <LabeledInput value={pin} onChangeText={setPin} placeholder="Parent PIN" secureTextEntry />
      <LabeledInput value={children} onChangeText={setChildren} placeholder="Children, comma separated" />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <AppButton
        label={pending ? "Saving..." : "Create family"}
        onPress={async () => {
          setPending(true);
          setError(null);
          try {
            await bootstrapFamily({
              familyName,
              timezone,
              pin,
              ownerDisplayName: ownerName,
              initialChildren: children
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
            });
          } catch (submitError) {
            setError(submitError instanceof Error ? submitError.message : "Setup failed.");
          } finally {
            setPending(false);
          }
        }}
      />
    </Surface>
  );
}

function DashboardSection({
  familyId,
  onEnterKidMode,
}: {
  familyId: string;
  onEnterKidMode: (childId: string) => Promise<void>;
}) {
  const dashboard = useQuery(api.dashboard.parentDashboard, { familyId });
  const quickAdd = useMutation(api.events.logAction);
  const logNote = useMutation(api.events.logParentNote);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>([]);
  const [shoutOut, setShoutOut] = useState("");
  const [noteText, setNoteText] = useState("");
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  if (!dashboard) {
    return <LoadingSurface label="Loading parent dashboard..." />;
  }

  const childIds = selectedChildIds.length > 0 ? selectedChildIds : dashboard.children.map((child) => child.id);
  const describeDashboardQuestOwner = (
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
  ) =>
    describeQuestOwnerLabel(
      dashboard.children,
      ownerScopeType,
      ownerScopeId,
    );
  const questLaneCards = [
    {
      key: `family_shared:${dashboard.family.id}`,
      label: "Family",
      activeCount: dashboard.activeQuests.filter(
        (quest) =>
          quest.ownerScopeType === "family_shared" &&
          quest.ownerScopeId === dashboard.family.id,
      ).length,
      queuedCount: dashboard.plannedQuests.filter(
        (quest) =>
          quest.ownerScopeType === "family_shared" &&
          quest.ownerScopeId === dashboard.family.id,
      ).length,
    },
    ...dashboard.children.map((child) => ({
      key: `child:${child.id}`,
      label: `${child.avatarEmoji} ${child.name}`,
      activeCount: dashboard.activeQuests.filter(
        (quest) =>
          quest.ownerScopeType === "child" && quest.ownerScopeId === child.id,
      ).length,
      queuedCount: dashboard.plannedQuests.filter(
        (quest) =>
          quest.ownerScopeType === "child" && quest.ownerScopeId === child.id,
      ).length,
    })),
  ];
  const questBoardSections = [
    {
      key: "active",
      title: "Active now",
      emptyLabel: "No quests are active right now.",
      quests: dashboard.activeQuests.map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}`,
        questName: quest.questName,
        ownerLabel: describeDashboardQuestOwner(
          quest.ownerScopeType,
          quest.ownerScopeId,
        ),
        stateLabel: "Active",
        progressLabel: quest.progressLabel,
        rewardLabel: quest.unlockName,
      })),
    },
    {
      key: "queued",
      title: "Queued next",
      emptyLabel: "No quests are waiting in the queue.",
      quests: dashboard.plannedQuests.map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-queued`,
        questName: quest.questName,
        ownerLabel: describeDashboardQuestOwner(
          quest.ownerScopeType,
          quest.ownerScopeId,
        ),
        stateLabel: "Queued",
        progressLabel: `Queue #${quest.queuePosition + 1} · ${quest.progressLabel}`,
        rewardLabel: quest.unlockName,
      })),
    },
    {
      key: "completed",
      title: "Recently completed",
      emptyLabel: "No completed quests yet.",
      quests: dashboard.completedQuests.slice(0, 6).map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-done`,
        questName: quest.questName,
        ownerLabel: describeDashboardQuestOwner(
          quest.ownerScopeType,
          quest.ownerScopeId,
        ),
        stateLabel: "Completed",
        progressLabel: quest.progressLabel,
        rewardLabel: quest.unlockName,
      })),
    },
    {
      key: "canceled",
      title: "Canceled",
      emptyLabel: "No canceled quests.",
      quests: dashboard.canceledQuests.slice(0, 4).map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-canceled`,
        questName: quest.questName,
        ownerLabel: describeDashboardQuestOwner(
          quest.ownerScopeType,
          quest.ownerScopeId,
        ),
        stateLabel: "Canceled",
        progressLabel: quest.progressLabel,
        rewardLabel: quest.unlockName,
      })),
    },
  ];

  return (
    <View style={styles.sectionStack}>
      <Surface tone="paper">
        <SectionHeading title="Children" caption="Pick one, many, or everyone." />
        <View style={styles.badgeRow}>
          <Chip
            label="All"
            active={selectedChildIds.length === 0 || selectedChildIds.length === dashboard.children.length}
            onPress={() => setSelectedChildIds([])}
          />
          {dashboard.children.map((child) => {
            const active = childIds.includes(child.id);
            return (
              <Chip
                key={child.id}
                label={`${child.avatarEmoji} ${child.name}`}
                active={active}
                onPress={() =>
                  setSelectedChildIds((current) =>
                    active ? current.filter((item) => item !== child.id) : [...current, child.id],
                  )
                }
              />
            );
          })}
        </View>
      </Surface>

      <Surface tone="sky">
        <SectionHeading title="Shout-out" caption="Feeds the character greeting." />
        <LabeledInput value={shoutOut} onChangeText={setShoutOut} placeholder="Short note" multiline />
        <AppButton
          label="Save note"
          tone="secondary"
          onPress={async () => {
            await logNote({ familyId, childIds, noteText: shoutOut });
            setShoutOut("");
          }}
        />
      </Surface>

      <Surface tone="paper">
        <SectionHeading title="Quick add" caption="Optional note goes with each action." />
        <LabeledInput value={noteText} onChangeText={setNoteText} placeholder="Optional note" multiline />
        <View style={styles.cardGrid}>
          {dashboard.actions
            .filter((action) => action.status === "active")
            .map((action) => {
              const limitedChild = childIds.find(
                (childId) => !dashboard.actionAvailabilityByChild[childId]?.[action.id]?.allowed,
              );
              return (
                <Surface key={action.id} tone={limitedChild ? "sand" : "paper"}>
                  <SectionHeading
                    title={action.name}
                    caption={`+${action.pointsAwarded} pts`}
                  />
                  <AppButton
                    label={limitedChild ? "Rate limited" : busyActionId === action.id ? "Saving..." : "Log action"}
                    onPress={async () => {
                      setBusyActionId(action.id);
                      try {
                        await quickAdd({
                          familyId,
                          childIds,
                          actionDefinitionId: action.id,
                          noteText: noteText.trim() || undefined,
                          idempotencyKey: `${Date.now()}-${action.id}`,
                        });
                        setNoteText("");
                      } finally {
                        setBusyActionId(null);
                      }
                    }}
                    tone={limitedChild ? "ghost" : "primary"}
                  />
                </Surface>
              );
            })}
        </View>
      </Surface>

      <Surface tone="grass">
        <SectionHeading title="Balances" caption="Current point totals and kid-mode handoff." />
        <View style={styles.cardGrid}>
          {dashboard.children.map((child) => (
            <Surface key={child.id} tone="paper">
              <SectionHeading
                title={`${child.avatarEmoji} ${child.name}`}
                caption={`${sumPoints(dashboard.balancesByChild[child.id])} total points`}
              />
              <AppButton label="Enter kid mode" tone="secondary" onPress={() => void onEnterKidMode(child.id)} />
            </Surface>
          ))}
        </View>
      </Surface>

      <Surface tone="paper">
        <SectionHeading
          title="Quest board"
          caption="Rewards are paired when a quest enters the queue."
        />
        <View style={styles.questLaneGrid}>
          {questLaneCards.map((lane) => (
            <View key={lane.key} style={styles.questLaneCard}>
              <Text style={styles.questLaneLabel}>{lane.label}</Text>
              <Text style={styles.questLaneValue}>
                {lane.activeCount}/{dashboard.activeQuestLimitPerOwner}
              </Text>
              <Text style={styles.questLaneCaption}>
                {lane.queuedCount > 0
                  ? `${lane.queuedCount} waiting`
                  : "Queue clear"}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.questBoardSectionList}>
          {questBoardSections.map((section) => (
            <View key={section.key} style={styles.questBoardSection}>
              <Text style={styles.questBoardSectionTitle}>{section.title}</Text>
              <View style={styles.questBoardCardList}>
                {section.quests.length ? (
                  section.quests.map((quest) => (
                    <View key={quest.key} style={styles.questBoardCard}>
                      <View style={styles.questBoardBadgeRow}>
                        <View style={styles.questBoardBadge}>
                          <Text style={styles.questBoardBadgeLabel}>
                            {quest.ownerLabel}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.questBoardBadge,
                            styles.questBoardStateBadge,
                          ]}
                        >
                          <Text style={styles.questBoardStateBadgeLabel}>
                            {quest.stateLabel}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.listTitle}>{quest.questName}</Text>
                      <Text style={styles.listSubtitle}>{quest.progressLabel}</Text>
                      {quest.rewardLabel ? (
                        <Text style={styles.questBoardRewardText}>
                          Reward: {quest.rewardLabel}
                        </Text>
                      ) : null}
                    </View>
                  ))
                ) : (
                  <Text style={styles.listSubtitle}>{section.emptyLabel}</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      </Surface>
    </View>
  );
}

function ApprovalsSection({ familyId }: { familyId: string }) {
  const approvals = useQuery(api.dashboard.pendingApprovals, { familyId });
  const approveAction = useMutation(api.events.approveActionRequest);
  const rejectAction = useMutation(api.events.rejectActionRequest);
  const approveTicket = useMutation(api.events.approveTicketRequest);
  const rejectTicket = useMutation(api.events.rejectTicketRequest);

  if (!approvals) {
    return <LoadingSurface label="Loading approvals..." />;
  }

  return (
    <View style={styles.sectionStack}>
      <Surface tone="sky">
        <SectionHeading title="Action requests" caption="Child asks for credit, parent decides." />
        {approvals.pendingActionRequests.length === 0 ? <Pill text="No pending actions" /> : null}
        <View style={styles.list}>
          {approvals.pendingActionRequests.map((request) => (
            <View key={request.requestId} style={styles.requestCard}>
              <Text style={styles.listTitle}>{request.actionName}</Text>
              <Text style={styles.listSubtitle}>{request.noteText || "No note"}</Text>
              <View style={styles.actionRow}>
                <AppButton label="Approve" onPress={() => approveAction({ familyId, requestEventId: request.requestId })} />
                <AppButton
                  label="Reject"
                  tone="ghost"
                  onPress={() => rejectAction({ familyId, requestEventId: request.requestId, reason: "Not this time" })}
                />
              </View>
            </View>
          ))}
        </View>
      </Surface>

      <Surface tone="sand">
        <SectionHeading title="Ticket requests" caption="Points are only spent on approval." />
        {approvals.pendingTicketRequests.length === 0 ? <Pill text="No pending tickets" /> : null}
        <View style={styles.list}>
          {approvals.pendingTicketRequests.map((request) => (
            <View key={request.requestId} style={styles.requestCard}>
              <Text style={styles.listTitle}>{request.ticketName}</Text>
              <Text style={styles.listSubtitle}>{request.costPoints} points</Text>
              <View style={styles.actionRow}>
                <AppButton label="Approve" onPress={() => approveTicket({ familyId, requestEventId: request.requestId })} />
                <AppButton
                  label="Reject"
                  tone="ghost"
                  onPress={() => rejectTicket({ familyId, requestEventId: request.requestId, reason: "Try later" })}
                />
              </View>
            </View>
          ))}
        </View>
      </Surface>
    </View>
  );
}

function HistorySection({ familyId }: { familyId: string }) {
  const history = useQuery(api.dashboard.history, { familyId });
  const voidAction = useMutation(api.events.voidAction);

  if (!history) {
    return <LoadingSurface label="Loading history..." />;
  }

  return (
    <Surface tone="paper">
      <SectionHeading title="Recent history" caption="Append-only with correction flow." />
      <View style={styles.list}>
        {history.map((entry) => (
          <View key={entry.id} style={styles.listRow}>
            <View style={{ gap: 2, flex: 1 }}>
              <Text style={styles.listTitle}>{entry.title}</Text>
              <Text style={styles.listSubtitle}>{entry.subtitle}</Text>
            </View>
            {entry.kind === "action" ? (
              <AppButton
                label="Void"
                tone="ghost"
                onPress={() => voidAction({ familyId, eventId: entry.id, reason: "Parent correction" })}
              />
            ) : (
              <Pill text={entry.kind} />
            )}
          </View>
        ))}
      </View>
    </Surface>
  );
}

function FamilySection({ familyId }: { familyId: string }) {
  const family = useQuery(api.families.members, { familyId });
  const addChild = useMutation(api.families.addChild);
  const createInvite = useMutation(api.families.createInvite);
  const [childName, setChildName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [latestInvite, setLatestInvite] = useState<string | null>(null);

  if (!family) {
    return <LoadingSurface label="Loading family..." />;
  }

  return (
    <View style={styles.sectionStack}>
      <Surface tone="paper">
        <SectionHeading title="Parents" caption="Family-scoped membership." />
        <View style={styles.list}>
          {family.memberships.map((member) => (
            <View key={member.id} style={styles.listRow}>
              <View style={{ gap: 2 }}>
                <Text style={styles.listTitle}>{member.displayName}</Text>
                <Text style={styles.listSubtitle}>{member.email}</Text>
              </View>
              <Pill text={member.role} />
            </View>
          ))}
        </View>
      </Surface>

      <Surface tone="sky">
        <SectionHeading title="Children" caption="Add profiles for kid mode and quest tracking." />
        <LabeledInput value={childName} onChangeText={setChildName} placeholder="Child name" />
        <AppButton
          label="Add child"
          onPress={async () => {
            await addChild({ familyId, name: childName });
            setChildName("");
          }}
        />
        <View style={styles.badgeRow}>
          {family.children.map((child) => (
            <Pill key={child.id} text={`${child.avatarEmoji} ${child.name}`} />
          ))}
        </View>
      </Surface>

      <Surface tone="sand">
        <SectionHeading title="Invite parent" caption="Create an email invite or share the code." />
        <LabeledInput value={inviteEmail} onChangeText={setInviteEmail} placeholder="Email (optional)" />
        <AppButton
          label="Create invite"
          tone="secondary"
          onPress={async () => {
            const result = await createInvite({ familyId, email: inviteEmail || undefined });
            setLatestInvite(result.inviteCode);
            setInviteEmail("");
          }}
        />
        {latestInvite ? <Pill text={`Code: ${latestInvite}`} /> : null}
      </Surface>
    </View>
  );
}

type MoreScreenKey = "root" | "history" | "family";

function MoreSection({
  familyId,
  selectedChildId,
  bottomNavHeight,
  onEnterKidMode,
  onSignOut,
}: {
  familyId: string;
  selectedChildId: string | null;
  bottomNavHeight: number;
  onEnterKidMode: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const [screen, setScreen] = useState<MoreScreenKey>("root");

  const menuItems: Array<{
    key: string;
    title: string;
    subtitle: string;
    icon: string;
    onPress: () => void | Promise<void>;
  }> = [
    {
      key: "history",
      title: "History",
      subtitle: "Recent activity",
      icon: "H",
      onPress: () => setScreen("history"),
    },
    {
      key: "family",
      title: "Family",
      subtitle: "Parents and kids",
      icon: "F",
      onPress: () => setScreen("family"),
    },
    {
      key: "kid-mode",
      title: "Kid mode",
      subtitle: selectedChildId ? "Open selected child" : "Pick a child in Add",
      icon: "K",
      onPress: () => {
        if (!selectedChildId) {
          return;
        }
        void onEnterKidMode();
      },
    },
    {
      key: "sign-out",
      title: "Sign out",
      subtitle: "Leave parent mode",
      icon: "S",
      onPress: () => void onSignOut(),
    },
  ];

  return (
    <ScreenStack style={styles.moreStack}>
      <ScreenStackItem
        activityState={screen === "root" ? 2 : 0}
        screenId="more-root"
        headerConfig={{ hidden: true }}
      >
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomNavHeight + spacing.lg }]}>
          <ParentScreenHeader title="More" />
          <ParentScreenInset>
            <View style={styles.moreMenuGrid}>
              {menuItems.map((item) => (
                <Pressable key={item.key} onPress={item.onPress} style={styles.moreMenuCard}>
                  <Text style={styles.moreMenuIcon}>{item.icon}</Text>
                  <View style={styles.moreMenuText}>
                    <Text style={styles.moreMenuTitle}>{item.title}</Text>
                    <Text style={styles.moreMenuSubtitle}>{item.subtitle}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </ParentScreenInset>
        </ScrollView>
      </ScreenStackItem>

      <ScreenStackItem
        activityState={screen === "history" ? 2 : 0}
        screenId="more-history"
        gestureEnabled
        onDismissed={() => setScreen("root")}
        headerConfig={{
          title: "History",
          backTitleVisible: false,
          hideShadow: true,
        }}
      >
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: spacing.md, paddingBottom: bottomNavHeight + spacing.lg }]}>
          <HistorySection familyId={familyId} />
        </ScrollView>
      </ScreenStackItem>

      <ScreenStackItem
        activityState={screen === "family" ? 2 : 0}
        screenId="more-family"
        gestureEnabled
        onDismissed={() => setScreen("root")}
        headerConfig={{
          title: "Family",
          backTitleVisible: false,
          hideShadow: true,
        }}
      >
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: spacing.md, paddingBottom: bottomNavHeight + spacing.lg }]}>
          <FamilySection familyId={familyId} />
        </ScrollView>
      </ScreenStackItem>
    </ScreenStack>
  );
}

function ConfigSection({
  familyId,
  setHasPendingChanges,
  bottomNavHeight,
  showApplyChanges,
  applyingConfigChanges,
  onApplyChanges,
}: {
  familyId: string;
  setHasPendingChanges: Dispatch<SetStateAction<boolean>>;
  bottomNavHeight: number;
  showApplyChanges: boolean;
  applyingConfigChanges: boolean;
  onApplyChanges: () => Promise<void>;
}) {
  type ConfigTab = "actions" | "points" | "tickets" | "quests" | "ai" | "world";
  type CreateOption = "action" | "ticket" | "point" | "quest" | "action_category" | "ticket_category";
  type EditTarget =
    | {
        kind: "category";
        id: string;
        name: string;
        panelType: "actions" | "tickets";
        parentCategoryId: string | null;
        sortOrder: number;
        status: "active" | "archived";
      }
    | {
        kind: "point";
        id: string;
        name: string;
        icon: PointType["icon"];
        status: "active" | "archived";
      }
    | {
        kind: "action";
        id: string;
        name: string;
        pointTypeId: string;
        pointsAwarded: number;
        categoryId: string | null;
        rateLimitPolicy: unknown;
        sortOrder: number;
        status: "active" | "archived";
      }
    | {
        kind: "ticket";
        id: string;
        name: string;
        pointTypeId: string;
        costPoints: number;
        categoryId: string | null;
        rateLimitPolicy: unknown;
        sortOrder: number;
        status: "active" | "archived";
      }
    | {
        kind: "quest";
        id: string;
        name: string;
        ownerScopeType: "child" | "family_shared";
        ownerScopeId: string;
        templateType: Quest["templateType"];
        templateParams: Quest["templateParams"];
        sourceType: "parent_created" | "system_generated_default";
        preferredTheme: string | null;
        assignedUnlockDefinitionId: string;
        position: number;
        state: Quest["state"];
      };
  const data = useQuery(api.config.editorState, { familyId });
  const upsertPointType = useMutation(api.config.upsertPointType);
  const upsertCategory = useMutation(api.config.upsertCategory);
  const upsertAction = useMutation(api.config.upsertActionDefinition);
  const upsertTicket = useMutation(api.config.upsertTicketDefinition);
  const upsertQuest = useMutation(api.config.upsertQuest);
  const reorderQuests = useMutation(api.config.reorderQuests);
  const cancelQuest = useMutation(api.config.cancelQuest);
  const reorderConfigEntities = useMutation(api.config.reorderConfigEntities);
  const saveAiProfile = useMutation(api.config.saveAiProfile);
  const setChildCharacter = useMutation(api.families.setChildCharacter);
  const setWorldParameterValue = useMutation(api.config.setWorldParameterValue);
  const clearWorldParameterValue = useMutation(api.config.clearWorldParameterValue);
  const generateImageUploadUrl = useMutation(api.media.generateImageUploadUrl);
  const finalizeImageUpload = useMutation(api.media.finalizeImageUpload);
  const familyMedia = useQuery(api.media.listFamilyMedia, { familyId }) ?? [];
  const setConfigEntityStatus = useMutation(api.config.setConfigEntityStatus);
  const [activeTab, setActiveTab] = useState<ConfigTab>("actions");
  const [questTarget, setQuestTarget] = useState("5");
  const [aiTone, setAiTone] = useState("funny, calm");
  const [childCharacterDrafts, setChildCharacterDrafts] = useState<Record<string, string>>({});
  const [childCharacterNameDrafts, setChildCharacterNameDrafts] = useState<Record<string, string>>({});
  const [aiProfilePending, setAiProfilePending] = useState(false);
  const [aiProfileError, setAiProfileError] = useState<string | null>(null);
  const [worldParameterDrafts, setWorldParameterDrafts] = useState<Record<string, ParameterValue>>({});
  const [savingWorldParameterKey, setSavingWorldParameterKey] = useState<string | null>(null);
  const [uploadingWorldParameterKey, setUploadingWorldParameterKey] = useState<string | null>(null);
  const [worldParameterError, setWorldParameterError] = useState<string | null>(null);
  const [showCreateChooser, setShowCreateChooser] = useState(false);
  const [createOption, setCreateOption] = useState<CreateOption | null>(null);
  const [createPending, setCreatePending] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editName, setEditName] = useState("");
  const [editIcon, setEditIcon] = useState<PointType["icon"]>("star");
  const [editPointTypeId, setEditPointTypeId] = useState("");
  const [editValue, setEditValue] = useState(10);
  const [editRateLimitType, setEditRateLimitType] = useState<ActionDefinition["rateLimitPolicy"]["type"]>("none");
  const [editRateLimitMaxCount, setEditRateLimitMaxCount] = useState(1);
  const [editRateLimitUnit, setEditRateLimitUnit] = useState<"day" | "week" | "month">("day");
  const [editScopeType, setEditScopeType] = useState<"child" | "family_shared">("child");
  const [editTemplateType, setEditTemplateType] = useState<Quest["templateType"]>("action_count");
  const [editQuestOwnerScopeId, setEditQuestOwnerScopeId] = useState("family");
  const [editQuestActionDefinitionId, setEditQuestActionDefinitionId] = useState("none");
  const [editQuestPointTypeId, setEditQuestPointTypeId] = useState("none");
  const [editQuestTargetCount, setEditQuestTargetCount] = useState(1);
  const [editQuestDurationDays, setEditQuestDurationDays] = useState(7);
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [isDraggingConfigItem, setIsDraggingConfigItem] = useState(false);
  const [actionRowsOverride, setActionRowsOverride] = useState<Array<CatalogListRow<ActionDefinition>> | null>(null);
  const [ticketRowsOverride, setTicketRowsOverride] = useState<Array<CatalogListRow<TicketDefinition>> | null>(null);
  const [pointItemsOverride, setPointItemsOverride] = useState<PointType[] | null>(null);
  const [questItemsOverride, setQuestItemsOverride] = useState<Quest[] | null>(null);
  const hasPendingChanges = data ? data.editable.configVersion.id !== data.publishedConfigVersionId : false;
  const editable = data?.editable;
  const firstPointType = editable?.pointTypes.find((item) => item.status === "active");
  const firstActionDefinition = editable?.actionDefinitions.find((item) => item.status === "active");
  const actionCategories = editable?.categories.filter(
    (item) => item.panelType === "actions" && item.status === "active",
  ) ?? [];
  const ticketCategories = editable?.categories.filter(
    (item) => item.panelType === "tickets" && item.status === "active",
  ) ?? [];
  const archivedActionCategories = editable?.categories.filter(
    (item) => item.panelType === "actions" && item.status === "archived",
  ) ?? [];
  const archivedTicketCategories = editable?.categories.filter(
    (item) => item.panelType === "tickets" && item.status === "archived",
  ) ?? [];
  const activeActions = editable?.actionDefinitions.filter((item) => item.status === "active") ?? [];
  const activeTickets = editable?.ticketDefinitions.filter((item) => item.status === "active") ?? [];
  const activePointTypes = editable?.pointTypes.filter((item) => item.status === "active") ?? [];
  const openQuests =
    editable?.quests.filter(
      (item) => item.state === "active" || item.state === "queued",
    ) ?? [];
  const archivedActions = editable?.actionDefinitions.filter((item) => item.status === "archived") ?? [];
  const archivedTickets = editable?.ticketDefinitions.filter((item) => item.status === "archived") ?? [];
  const archivedPointTypes = editable?.pointTypes.filter((item) => item.status === "archived") ?? [];
  const sharedWorldParameters = exposedWorldParameters.filter(
    (parameter) => parameter.ownerScopeType === "family_shared",
  );
  const childWorldParameters = exposedWorldParameters.filter(
    (parameter) => parameter.ownerScopeType === "child",
  );
  const actionSignature = [
    ...actionCategories.map((item) => `${item.id}:${item.sortOrder}`),
    ...activeActions.map((item) => `${item.id}:${item.categoryId ?? "none"}:${item.sortOrder}`),
  ].join("|");
  const ticketSignature = [
    ...ticketCategories.map((item) => `${item.id}:${item.sortOrder}`),
    ...activeTickets.map((item) => `${item.id}:${item.categoryId ?? "none"}:${item.sortOrder}`),
  ].join("|");
  const pointSignature = activePointTypes.map((item) => `${item.id}:${item.sortOrder}`).join("|");
  const questSignature = openQuests
    .map((item) => `${item.id}:${item.ownerScopeType}:${item.ownerScopeId}:${item.position}:${item.state}`)
    .join("|");
  const derivedActionRows = buildCatalogRows(actionCategories, activeActions, (item) => `${item.pointsAwarded} pt`);
  const derivedTicketRows = buildCatalogRows(ticketCategories, activeTickets, (item) => `${item.costPoints} pt`);
  const derivedPointItems = [...activePointTypes].sort((left, right) => left.sortOrder - right.sortOrder);
  const derivedQuestItems = [...openQuests].sort(compareQuestItems);
  const actionRows = actionRowsOverride ?? derivedActionRows;
  const ticketRows = ticketRowsOverride ?? derivedTicketRows;
  const pointItems = pointItemsOverride ?? derivedPointItems;
  const questItems = questItemsOverride ?? derivedQuestItems;
  const savedAiTone = editable?.aiProfile?.tonePrefs.join(", ") ?? "";
  const childCharacterSignature = JSON.stringify(
    editable?.children.map((child) => ({
      id: child.id,
      selectedCharacterId: child.selectedCharacterId,
      characterDisplayName: child.characterDisplayName,
    })) ?? [],
  );

  useEffect(() => {
    setHasPendingChanges(hasPendingChanges);
    return () => setHasPendingChanges(false);
  }, [hasPendingChanges, setHasPendingChanges]);

  useEffect(() => {
    setAiTone(savedAiTone);
  }, [savedAiTone]);

  useEffect(() => {
    if (!childCharacterSignature) {
      setChildCharacterDrafts({});
      setChildCharacterNameDrafts({});
      return;
    }

    const parsed = JSON.parse(childCharacterSignature) as Array<{
      id: string;
      selectedCharacterId: string;
      characterDisplayName: string;
    }>;
    setChildCharacterDrafts(
      Object.fromEntries(
        parsed.map((child) => [child.id, child.selectedCharacterId]),
      ),
    );
    setChildCharacterNameDrafts(
      Object.fromEntries(
        parsed.map((child) => [child.id, child.characterDisplayName]),
      ),
    );
  }, [childCharacterSignature]);

  useEffect(() => {
    setActionRowsOverride(null);
  }, [actionSignature]);

  useEffect(() => {
    setTicketRowsOverride(null);
  }, [ticketSignature]);

  useEffect(() => {
    setPointItemsOverride(null);
  }, [pointSignature]);

  useEffect(() => {
    setQuestItemsOverride(null);
  }, [questSignature]);

  if (!data || !editable) {
    return (
      <View style={styles.configureSection}>
        <LoadingSurface label="Loading config..." />
      </View>
    );
  }
  const loadedEditable = editable;
  const childQuestOwnerOptions = loadedEditable.children.map((child) => ({
    value: child.id,
    label: child.name,
  }));
  const defaultChildQuestOwnerId =
    loadedEditable.children[0]?.id ?? "none";

  function describeQuestOwner(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
  ) {
    return describeQuestOwnerLabel(
      loadedEditable.children,
      ownerScopeType,
      ownerScopeId,
    );
  }

  function normalizeOptionalText(value: string) {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  async function handleSaveAiProfile() {
    if (aiProfilePending) {
      return;
    }

    setAiProfilePending(true);
    setAiProfileError(null);
    try {
      await saveAiProfile({
        familyId,
        tonePrefs: aiTone.split(",").map((item) => item.trim()).filter(Boolean),
        communicationPrefs: ["short"],
        childContext: [],
        specialDaysJson: "[]",
        safetyStatus: "approved",
      });

      const changedChildren = loadedEditable.children.filter((child) => {
        const nextCharacterId =
          childCharacterDrafts[child.id] ?? child.selectedCharacterId;
        const nextCharacterDisplayName =
          childCharacterNameDrafts[child.id] ?? child.characterDisplayName;
        return (
          nextCharacterId !== child.selectedCharacterId ||
          nextCharacterDisplayName !== child.characterDisplayName
        );
      });

      await Promise.all(
        changedChildren.map((child) =>
          setChildCharacter({
            familyId,
            childId: child.id,
            selectedCharacterId:
              childCharacterDrafts[child.id] ?? child.selectedCharacterId,
            characterDisplayName:
              childCharacterNameDrafts[child.id] ?? child.characterDisplayName,
          }),
        ),
      );
    } catch (error) {
      setAiProfileError(
        error instanceof Error ? error.message : "Couldn't save the AI profile.",
      );
    } finally {
      setAiProfilePending(false);
    }
  }

  function getSavedWorldParameterValue(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameterKey: string,
  ) {
    return loadedEditable.worldParameterValues.find(
      (entry) =>
        entry.ownerScopeType === ownerScopeType &&
        entry.ownerScopeId === ownerScopeId &&
        entry.parameterKey === parameterKey,
    )?.value;
  }

  function getDraftWorldParameterValue(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameter: (typeof exposedWorldParameters)[number],
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameter.key,
    );
    return (
      worldParameterDrafts[fieldKey] ??
      getSavedWorldParameterValue(ownerScopeType, ownerScopeId, parameter.key) ??
      parameter.defaultValue
    );
  }

  function updateWorldParameterDraft(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameterKey: string,
    value: ParameterValue,
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameterKey,
    );
    setWorldParameterDrafts((current) => ({
      ...current,
      [fieldKey]: value,
    }));
  }

  async function saveParameterValue(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameter: (typeof exposedWorldParameters)[number],
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameter.key,
    );
    const value = getDraftWorldParameterValue(
      ownerScopeType,
      ownerScopeId,
      parameter,
    );
    setSavingWorldParameterKey(fieldKey);
    setWorldParameterError(null);
    try {
      await setWorldParameterValue({
        familyId,
        ownerScopeType,
        ownerScopeId,
        parameterKey: parameter.key,
        value,
      });
      setWorldParameterDrafts((current) => {
        const next = { ...current };
        delete next[fieldKey];
        return next;
      });
    } catch (submissionError) {
      setWorldParameterError(
        submissionError instanceof Error
          ? submissionError.message
          : "Could not save world parameter.",
      );
    } finally {
      setSavingWorldParameterKey(null);
    }
  }

  async function clearParameterValue(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameterKey: string,
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameterKey,
    );
    setSavingWorldParameterKey(fieldKey);
    setWorldParameterError(null);
    try {
      await clearWorldParameterValue({
        familyId,
        ownerScopeType,
        ownerScopeId,
        parameterKey,
      });
      setWorldParameterDrafts((current) => {
        const next = { ...current };
        delete next[fieldKey];
        return next;
      });
    } catch (submissionError) {
      setWorldParameterError(
        submissionError instanceof Error
          ? submissionError.message
          : "Could not clear world parameter.",
      );
    } finally {
      setSavingWorldParameterKey(null);
    }
  }

  async function uploadWorldParameterImage(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameterKey: string,
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameterKey,
    );
    setUploadingWorldParameterKey(fieldKey);
    setWorldParameterError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error("Photo library access is required to upload images.");
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.9,
      });
      if (pickerResult.canceled) {
        return;
      }

      const selectedAsset = pickerResult.assets[0];
      if (!selectedAsset?.uri) {
        throw new Error("Could not read the selected image.");
      }

      const contentType = selectedAsset.mimeType ?? "image/jpeg";
      if (!contentType.startsWith("image/")) {
        throw new Error("Choose an image file.");
      }

      const { uploadUrl } = await generateImageUploadUrl({
        familyId,
        ownerScopeType,
        ownerScopeId,
      });
      const fileResponse = await fetch(selectedAsset.uri);
      const fileBlob = await fileResponse.blob();
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": contentType,
        },
        body: fileBlob,
      });
      if (!uploadResponse.ok) {
        throw new Error("Could not upload image.");
      }

      const uploadPayload = (await uploadResponse.json()) as {
        storageId?: string;
      };
      if (!uploadPayload.storageId) {
        throw new Error("Upload did not return a storage id.");
      }

      const { mediaId } = await finalizeImageUpload({
        familyId,
        ownerScopeType,
        ownerScopeId,
        storageId: uploadPayload.storageId as never,
        filename: selectedAsset.fileName ?? `image-${Date.now()}.jpg`,
        contentType,
        sizeBytes: selectedAsset.fileSize ?? fileBlob.size,
      });
      updateWorldParameterDraft(
        ownerScopeType,
        ownerScopeId,
        parameterKey,
        mediaId,
      );
    } catch (uploadError) {
      setWorldParameterError(
        uploadError instanceof Error
          ? uploadError.message
          : "Could not upload image.",
      );
    } finally {
      setUploadingWorldParameterKey(null);
    }
  }

  function renderWorldParameterField(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
    parameter: (typeof exposedWorldParameters)[number],
  ) {
    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameter.key,
    );
    const value = getDraftWorldParameterValue(
      ownerScopeType,
      ownerScopeId,
      parameter,
    );
    const saving = savingWorldParameterKey === fieldKey;
    const uploading = uploadingWorldParameterKey === fieldKey;
    const savedValue = getSavedWorldParameterValue(
      ownerScopeType,
      ownerScopeId,
      parameter.key,
    );
    const ownerMedia = familyMedia.filter(
      (media) =>
        media.ownerScopeType === ownerScopeType &&
        media.ownerScopeId === ownerScopeId,
    );
    const selectedMedia =
      parameter.valueType === "image" && typeof value === "string"
        ? ownerMedia.find((media) => media.id === value) ?? null
        : null;
    const isUsingDefaultAsset =
      parameter.valueType === "image" &&
      typeof value === "string" &&
      value.length > 0 &&
      selectedMedia === null;

    return (
      <View key={fieldKey} style={styles.worldParameterField}>
        <View style={styles.worldParameterFieldHeader}>
          <Text style={styles.worldParameterFieldLabel}>{parameter.label}</Text>
          <Pill
            text={
              parameter.valueType === "image"
                ? "Image"
                : parameter.valueType === "enum"
                  ? "Enum"
                  : parameter.valueType === "toggle"
                    ? "Toggle"
                    : parameter.valueType === "number"
                      ? "Number"
                      : "Text"
            }
          />
        </View>
        {parameter.valueType === "toggle" ? (
          <CheckboxField
            checked={Boolean(value)}
            label={Boolean(value) ? "Enabled" : "Disabled"}
            onChange={(checked) =>
              updateWorldParameterDraft(
                ownerScopeType,
                ownerScopeId,
                parameter.key,
                checked,
              )
            }
          />
        ) : parameter.valueType === "enum" ? (
          <SelectField
            value={String(value)}
            options={parameter.options.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            onChange={(nextValue) =>
              updateWorldParameterDraft(
                ownerScopeType,
                ownerScopeId,
                parameter.key,
                nextValue,
              )
            }
          />
        ) : parameter.valueType === "image" ? (
          <View style={styles.worldParameterImageStack}>
            {selectedMedia?.url ? (
              <View style={styles.worldParameterImagePreviewStack}>
                <Image
                  source={{ uri: selectedMedia.url }}
                  style={styles.worldParameterImagePreview}
                />
                <Text style={styles.worldParameterImageMeta}>
                  {imageLabelForMedia(selectedMedia)}
                </Text>
              </View>
            ) : isUsingDefaultAsset ? (
              <Text style={styles.worldParameterImageMeta}>
                Using prefab default asset: {String(value)}
              </Text>
            ) : null}
            <AppButton
              label={uploading ? "Uploading..." : "Choose image"}
              tone="secondary"
              onPress={() => {
                if (!uploading) {
                  void uploadWorldParameterImage(
                    ownerScopeType,
                    ownerScopeId,
                    parameter.key,
                  );
                }
              }}
            />
            <SelectField
              value={selectedMedia?.id ?? ""}
              options={[
                { value: "", label: "Select an uploaded image" },
                ...ownerMedia.map((media) => ({
                  value: media.id,
                  label: imageLabelForMedia(media),
                })),
              ]}
              onChange={(nextValue) => {
                if (!nextValue) {
                  return;
                }
                updateWorldParameterDraft(
                  ownerScopeType,
                  ownerScopeId,
                  parameter.key,
                  nextValue,
                );
              }}
            />
            {savedValue !== undefined ? (
              <AppButton
                label="Use default"
                tone="secondary"
                onPress={() => {
                  if (!saving) {
                    void clearParameterValue(
                      ownerScopeType,
                      ownerScopeId,
                      parameter.key,
                    );
                  }
                }}
              />
            ) : null}
          </View>
        ) : (
          <LabeledInput
            value={String(value)}
            onChangeText={(nextValue) =>
              updateWorldParameterDraft(
                ownerScopeType,
                ownerScopeId,
                parameter.key,
                parameter.valueType === "number"
                  ? Number(nextValue || 0)
                  : nextValue,
              )
            }
            placeholder={parameter.label}
            multiline={false}
            keyboardType={parameter.valueType === "number" ? "number-pad" : "default"}
          />
        )}
        <AppButton
          label={saving ? "Saving..." : "Save"}
          tone="secondary"
          onPress={() => {
            if (!saving && !uploading) {
              void saveParameterValue(ownerScopeType, ownerScopeId, parameter);
            }
          }}
        />
      </View>
    );
  }

  function loadRateLimitEditor(policy: ActionDefinition["rateLimitPolicy"] | TicketDefinition["rateLimitPolicy"] | unknown) {
    if (!isRecord(policy) || typeof policy.type !== "string") {
      setEditRateLimitType("none");
      setEditRateLimitMaxCount(1);
      setEditRateLimitUnit("day");
      return;
    }

    if (policy.type === "rolling_window") {
      setEditRateLimitType("rolling_window");
      setEditRateLimitMaxCount(coercePositiveInt(policy.maxCount, 1));
      const windowDays = coercePositiveInt(policy.windowDays, 1);
      setEditRateLimitUnit(windowDays >= 30 ? "month" : windowDays >= 7 ? "week" : "day");
      return;
    }

    if (policy.type === "once_per_day") {
      setEditRateLimitType(policy.type);
      setEditRateLimitMaxCount(1);
      setEditRateLimitUnit("day");
      return;
    }

    if (policy.type === "once_per_week") {
      setEditRateLimitType(policy.type);
      setEditRateLimitMaxCount(1);
      setEditRateLimitUnit("week");
      return;
    }

    setEditRateLimitType("none");
    setEditRateLimitMaxCount(1);
    setEditRateLimitUnit("day");
  }

  function buildRateLimitPolicy() {
    if (editRateLimitType === "none") {
      return { type: "none" as const };
    }

    if (editRateLimitMaxCount === 1 && editRateLimitUnit === "day") {
      return { type: "once_per_day" as const };
    }

    if (editRateLimitMaxCount === 1 && editRateLimitUnit === "week") {
      return { type: "once_per_week" as const };
    }

    const windowDays = editRateLimitUnit === "month" ? 30 : editRateLimitUnit === "week" ? 7 : 1;
    return {
      type: "rolling_window" as const,
      maxCount: Math.max(1, editRateLimitMaxCount),
      windowDays,
    };
  }

  function loadQuestTemplateParams(params: Quest["templateParams"] | unknown) {
    if (!isRecord(params)) {
      setEditQuestActionDefinitionId(firstActionDefinition?.id ?? "none");
      setEditQuestPointTypeId("none");
      setEditQuestTargetCount(Math.max(1, Number(questTarget) || 1));
      setEditQuestDurationDays(7);
      return;
    }

    setEditQuestActionDefinitionId(coerceNullableId(params.actionDefinitionId));
    setEditQuestPointTypeId(coerceNullableId(params.pointTypeId));
    setEditQuestTargetCount(coercePositiveInt(params.targetCount, Math.max(1, Number(questTarget) || 1)));
    const durationFromParams =
      typeof params.durationDays === "number" && Number.isFinite(params.durationDays) && params.durationDays > 0
        ? Math.floor(params.durationDays)
        : 7;
    setEditQuestDurationDays(durationFromParams);
  }

  function buildQuestTemplateParams() {
    return {
      actionDefinitionId: editQuestActionDefinitionId === "none" ? null : editQuestActionDefinitionId,
      pointTypeId: editQuestPointTypeId === "none" ? null : editQuestPointTypeId,
      targetCount: Math.max(1, editQuestTargetCount),
      durationDays: editTemplateType === "timeboxed_action_count" || editTemplateType === "timeboxed_point_total" ? Math.max(1, editQuestDurationDays) : null,
      startAt: null,
      endAt: null,
      retroactive: false,
    };
  }

  function resetEditorFields() {
    setEditName("");
    setEditIcon("star");
    setEditPointTypeId(firstPointType?.id ?? "");
    setEditValue(10);
    loadRateLimitEditor({ type: "none" });
    setEditScopeType("child");
    setEditQuestOwnerScopeId(defaultChildQuestOwnerId);
    setEditTemplateType("action_count");
    loadQuestTemplateParams({
      actionDefinitionId: firstActionDefinition?.id ?? null,
      pointTypeId: null,
      targetCount: Math.max(1, Number(questTarget) || 1),
      durationDays: 7,
      startAt: null,
      endAt: null,
      retroactive: false,
    });
  }

  function openCreateEditor(option: CreateOption) {
    resetEditorFields();
    setCreateError(null);
    if (option === "action") {
      setEditValue(10);
    } else if (option === "ticket") {
      setEditValue(50);
      loadRateLimitEditor({ type: "once_per_day" });
    }
    setCreateOption(option);
  }

  function openEditModal(target: EditTarget) {
    setEditTarget(target);
    setEditError(null);
    setEditName(target.name);

    if (target.kind === "category") {
      return;
    }

    if (target.kind === "point") {
      setEditIcon(target.icon);
      return;
    }

    if (target.kind === "action") {
      setEditPointTypeId(target.pointTypeId);
      setEditValue(target.pointsAwarded);
      loadRateLimitEditor(target.rateLimitPolicy);
      return;
    }

    if (target.kind === "ticket") {
      setEditPointTypeId(target.pointTypeId);
      setEditValue(target.costPoints);
      loadRateLimitEditor(target.rateLimitPolicy);
      return;
    }

    setEditScopeType(target.ownerScopeType);
    setEditQuestOwnerScopeId(
      target.ownerScopeType === "child"
        ? target.ownerScopeId
        : defaultChildQuestOwnerId,
    );
    setEditTemplateType(target.templateType);
    loadQuestTemplateParams(target.templateParams);
  }

  async function handleCreateSubmit() {
    const trimmedName = editName.trim();
    if (!createOption || !trimmedName) {
      return;
    }

    setCreatePending(true);
    setCreateError(null);
    try {
      if (createOption === "action_category") {
        await upsertCategory({
          familyId,
          panelType: "actions",
          name: trimmedName,
          sortOrder: actionCategories.length,
        });
      } else if (createOption === "ticket_category") {
        await upsertCategory({
          familyId,
          panelType: "tickets",
          name: trimmedName,
          sortOrder: ticketCategories.length,
        });
      } else if (createOption === "point") {
        await upsertPointType({ familyId, name: trimmedName, icon: editIcon.trim() || "star" });
      } else if (createOption === "quest") {
        await upsertQuest({
          familyId,
          name: trimmedName,
          ownerScopeType: editScopeType,
          ownerScopeId:
            editScopeType === "child" && editQuestOwnerScopeId !== "none"
              ? editQuestOwnerScopeId
              : undefined,
          templateType: editTemplateType,
          templateParamsJson: JSON.stringify(buildQuestTemplateParams()),
          sourceType: "parent_created",
          preferredTheme: undefined,
        });
      } else if (createOption === "action") {
        if (!firstPointType) {
          throw new Error("Create a point type first.");
        }
        await upsertAction({
          familyId,
          name: trimmedName,
          pointTypeId: editPointTypeId || firstPointType.id,
          pointsAwarded: Math.max(1, editValue),
          rateLimitPolicyJson: JSON.stringify(buildRateLimitPolicy()),
          sortOrder: editable!.actionDefinitions.length,
        });
      } else if (createOption === "ticket") {
        if (!firstPointType) {
          throw new Error("Create a point type first.");
        }
        await upsertTicket({
          familyId,
          name: trimmedName,
          pointTypeId: editPointTypeId || firstPointType.id,
          costPoints: Math.max(1, editValue),
          rateLimitPolicyJson: JSON.stringify(buildRateLimitPolicy()),
          sortOrder: editable!.ticketDefinitions.length,
        });
      }

      resetEditorFields();
      setCreateOption(null);
      setShowCreateChooser(false);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Couldn't create this item.");
    } finally {
      setCreatePending(false);
    }
  }

  async function handleEditSubmit() {
    const trimmedName = editName.trim();
    if (!editTarget || !trimmedName) {
      return;
    }

    setEditPending(true);
    setEditError(null);
    try {
      if (editTarget.kind === "point") {
        await upsertPointType({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          icon: editIcon.trim() || editTarget.icon,
        });
      } else if (editTarget.kind === "category") {
        await upsertCategory({
          familyId,
          id: editTarget.id,
          panelType: editTarget.panelType,
          name: trimmedName,
          parentCategoryId: editTarget.parentCategoryId ?? undefined,
          sortOrder: editTarget.sortOrder,
        });
      } else if (editTarget.kind === "action") {
        await upsertAction({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          pointTypeId: editPointTypeId,
          pointsAwarded: Math.max(1, editValue),
          categoryId: editTarget.categoryId ?? undefined,
          rateLimitPolicyJson: JSON.stringify(buildRateLimitPolicy()),
          sortOrder: editTarget.sortOrder,
        });
      } else if (editTarget.kind === "ticket") {
        await upsertTicket({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          pointTypeId: editPointTypeId,
          costPoints: Math.max(1, editValue),
          categoryId: editTarget.categoryId ?? undefined,
          rateLimitPolicyJson: JSON.stringify(buildRateLimitPolicy()),
          sortOrder: editTarget.sortOrder,
        });
      } else if (editTarget.kind === "quest") {
        await upsertQuest({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          ownerScopeType: editScopeType,
          ownerScopeId:
            editScopeType === "child" && editQuestOwnerScopeId !== "none"
              ? editQuestOwnerScopeId
              : undefined,
          templateType: editTemplateType,
          templateParamsJson: JSON.stringify(buildQuestTemplateParams()),
          sourceType: editTarget.sourceType,
          preferredTheme: editTarget.preferredTheme ?? undefined,
          position: editTarget.position,
        });
      }
      setEditTarget(null);
      setEditName("");
      setEditError(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Couldn't save changes.");
    } finally {
      setEditPending(false);
    }
  }

  async function handleEditStatusToggle() {
    if (!editTarget) {
      return;
    }

    const entityType =
      editTarget.kind === "category"
        ? "categories"
        : editTarget.kind === "action"
        ? "actionDefinitions"
        : editTarget.kind === "ticket"
          ? "ticketDefinitions"
          : "pointTypes";

    if (editTarget.kind === "quest") {
      await cancelQuest({
        familyId,
        questId: editTarget.id,
      });
    } else {
      await setConfigEntityStatus({
        familyId,
        entityType,
        id: editTarget.id,
        status: editTarget.status === "archived" ? "active" : "archived",
      });
    }
    setEditTarget(null);
    setEditName("");
    setEditError(null);
  }

  function renderEntityEditorFields(kind: CreateOption | EditTarget["kind"], mode: "create" | "edit") {
    const error = mode === "create" ? createError : editError;
    const showsActionSelector =
      editTemplateType === "action_count" ||
      editTemplateType === "streak_by_action" ||
      editTemplateType === "timeboxed_action_count" ||
      editTemplateType === "co_action_count" ||
      editTemplateType === "co_streak_by_action";
    const showsPointSelector = editTemplateType === "point_total_by_type" || editTemplateType === "timeboxed_point_total";
    const showsTimeboxFields = editTemplateType === "timeboxed_action_count" || editTemplateType === "timeboxed_point_total";
    const editQuestRewardLabel =
      editTarget?.kind === "quest"
        ? getQuestRewardLabel(editTarget.assignedUnlockDefinitionId)
        : null;

    return (
      <>
        <View style={styles.editFieldStack}>
          <Text style={styles.editFieldLabel}>Name</Text>
          <LabeledInput value={editName} onChangeText={setEditName} placeholder="Name" />
        </View>

        {kind === "point" ? (
          <View style={styles.editFieldStack}>
            <Text style={styles.editFieldLabel}>Icon</Text>
            <SelectField
              value={editIcon}
              options={pointIconOptions}
              onChange={(value) => setEditIcon(value as PointType["icon"])}
            />
          </View>
        ) : null}

        {kind === "action" || kind === "ticket" ? (
          <>
            <View style={styles.editFieldStack}>
              <Text style={styles.editFieldLabel}>Point</Text>
              <View style={styles.pointFieldRow}>
                <View style={styles.pointFieldSelectWrap}>
                  <SelectField
                    value={editPointTypeId}
                    options={(editable?.pointTypes ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                    onChange={setEditPointTypeId}
                  />
                </View>
                <View style={styles.pointFieldValueWrap}>
                  <StepperField value={editValue} onChange={setEditValue} min={1} />
                </View>
              </View>
            </View>
          </>
        ) : null}

        {kind === "action" || kind === "ticket" ? (
          <>
            <View style={styles.editFieldStack}>
              <Text style={styles.editFieldLabel}>Rate limit</Text>
              <CheckboxField
                checked={editRateLimitType !== "none"}
                label="Limit"
                onChange={(checked) => setEditRateLimitType(checked ? "rolling_window" : "none")}
              />
            </View>
            {editRateLimitType !== "none" ? (
              <View style={styles.rateLimitInlineRow}>
                <View style={styles.rateLimitStepperWrap}>
                  <StepperField value={editRateLimitMaxCount} onChange={setEditRateLimitMaxCount} min={1} />
                </View>
                <Text style={styles.rateLimitSlash}>/</Text>
                <View style={styles.rateLimitUnitWrap}>
                  <SelectField
                    value={editRateLimitUnit}
                    options={[...rateLimitUnitOptions]}
                    onChange={(value) => setEditRateLimitUnit(value as "day" | "week" | "month")}
                  />
                </View>
              </View>
            ) : null}
          </>
        ) : null}

        {kind === "quest" ? (
          <>
            {mode === "edit" && editQuestRewardLabel ? (
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Paired reward</Text>
                <Text style={styles.listSubtitle}>{editQuestRewardLabel}</Text>
              </View>
            ) : null}

            <View style={styles.editFieldStack}>
              <Text style={styles.editFieldLabel}>Scope</Text>
              <SelectField
                value={editScopeType}
                options={[...questScopeOptions]}
                onChange={(value) => {
                  const nextScopeType = value as "child" | "family_shared";
                  setEditScopeType(nextScopeType);
                  if (nextScopeType === "child") {
                    setEditQuestOwnerScopeId(defaultChildQuestOwnerId);
                  }
                }}
              />
            </View>

            {editScopeType === "child" ? (
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Child</Text>
                <SelectField
                  value={editQuestOwnerScopeId}
                  options={childQuestOwnerOptions}
                  onChange={setEditQuestOwnerScopeId}
                />
              </View>
            ) : null}

            <View style={styles.editFieldStack}>
              <Text style={styles.editFieldLabel}>Template type</Text>
              <SelectField
                value={editTemplateType}
                options={questTemplateOptions}
                onChange={(value) => setEditTemplateType(value as Quest["templateType"])}
              />
            </View>

            {showsActionSelector ? (
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Action</Text>
                <SelectField
                  value={editQuestActionDefinitionId}
                  options={[
                    { value: "none", label: "None" },
                    ...(editable?.actionDefinitions ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                  onChange={setEditQuestActionDefinitionId}
                />
              </View>
            ) : null}

            {showsPointSelector ? (
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Point type</Text>
                <SelectField
                  value={editQuestPointTypeId}
                  options={[
                    { value: "none", label: "None" },
                    ...(editable?.pointTypes ?? []).map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                  onChange={setEditQuestPointTypeId}
                />
              </View>
            ) : null}

            <View style={styles.editFieldStack}>
              <Text style={styles.editFieldLabel}>Target</Text>
              <StepperField value={editQuestTargetCount} onChange={setEditQuestTargetCount} min={1} />
            </View>

            {showsTimeboxFields ? (
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Duration (days)</Text>
                <StepperField value={editQuestDurationDays} onChange={setEditQuestDurationDays} min={1} />
              </View>
            ) : null}

          </>
        ) : null}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </>
    );
  }

  async function handlePointReorder(fromIndex: number, toIndex: number) {
    const nextItems = moveArrayItem(pointItems, fromIndex, toIndex).map((item, index) => ({
      ...item,
      sortOrder: index,
    }));
    setPointItemsOverride(nextItems);
    await reorderConfigEntities({
      familyId,
      entityType: "pointTypes",
      entries: nextItems.map((item) => ({
        id: item.id,
        sortOrder: item.sortOrder,
      })),
    });
  }

  async function handleQuestReorder(fromIndex: number, toIndex: number) {
    const movedQuest = questItems[fromIndex];
    const targetQuest = questItems[toIndex];
    if (!movedQuest || !targetQuest) {
      return;
    }
    if (
      movedQuest.ownerScopeType !== targetQuest.ownerScopeType ||
      movedQuest.ownerScopeId !== targetQuest.ownerScopeId
    ) {
      setQuestItemsOverride(null);
      return;
    }

    const reorderedItems = moveArrayItem(questItems, fromIndex, toIndex);
    const nextItems = reorderedItems.map((item) => ({ ...item }));
    let nextPosition = 0;
    for (const item of nextItems) {
      if (
        item.ownerScopeType === movedQuest.ownerScopeType &&
        item.ownerScopeId === movedQuest.ownerScopeId
      ) {
        item.position = nextPosition;
        nextPosition += 1;
      }
    }
    nextItems.sort(compareQuestItems);
    setQuestItemsOverride(nextItems);
    await reorderQuests({
      familyId,
      entries: nextItems.map((item) => ({
        id: item.id,
        position: item.position,
      })),
    });
  }

  async function handleActionReorder(fromIndex: number, toIndex: number) {
    const nextRows = moveArrayItem(actionRows, fromIndex, toIndex);
    setActionRowsOverride(nextRows);
    await reorderConfigEntities({
      familyId,
      entityType: "actionDefinitions",
      entries: buildReorderEntries(nextRows),
    });
  }

  async function handleTicketReorder(fromIndex: number, toIndex: number) {
    const nextRows = moveArrayItem(ticketRows, fromIndex, toIndex);
    setTicketRowsOverride(nextRows);
    await reorderConfigEntities({
      familyId,
      entityType: "ticketDefinitions",
      entries: buildReorderEntries(nextRows),
    });
  }

  const showConfigureFab =
    activeTab === "actions" || activeTab === "tickets" || activeTab === "points" || activeTab === "quests";
  const createChoices =
    activeTab === "points"
      ? []
      : activeTab === "quests"
        ? []
      : activeTab === "tickets"
      ? [
          { key: "ticket" as const, label: "Ticket" },
          { key: "ticket_category" as const, label: "Category" },
        ]
      : [
          { key: "action" as const, label: "Action" },
          { key: "action_category" as const, label: "Category" },
        ];
  const createTitle =
    createOption === "action"
      ? "New action"
      : createOption === "ticket"
        ? "New ticket"
        : createOption === "point"
          ? "New point"
          : createOption === "quest"
            ? "New quest"
        : "New category";
  const configFabBottomOffset = bottomNavHeight + spacing.lg;
  const configViewportHeight = Math.max(360, Dimensions.get("window").height - bottomNavHeight - 240);

  const configTabs: Array<SegmentedPagerTab<ConfigTab>> = [
    {
      key: "actions",
      label: "Actions",
      icon: "+",
      content: (
        <ReorderableCatalogGroup
          title="Actions"
          rows={actionRows}
          emptyLabel="No actions yet"
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          onDragStateChange={setIsDraggingConfigItem}
          onCategoryPress={(category) =>
            openEditModal({
              kind: "category",
              id: category.id,
              name: category.name,
              panelType: category.panelType,
              parentCategoryId: category.parentCategoryId,
              sortOrder: category.sortOrder,
              status: category.status,
            })
          }
          onItemPress={(item) =>
            openEditModal({
              kind: "action",
              id: item.id,
              name: item.name,
              pointTypeId: item.pointTypeId,
              pointsAwarded: item.pointsAwarded,
              categoryId: item.categoryId,
              rateLimitPolicy: item.rateLimitPolicy,
              sortOrder: item.sortOrder,
              status: item.status,
            })
          }
          archivedCategories={archivedActionCategories}
          archivedItems={archivedActions}
          formatArchivedTrailingText={(item) => `${item.pointsAwarded} pt`}
          onReordered={handleActionReorder}
        />
      ),
    },
    {
      key: "points",
      label: "Points",
      icon: "$",
      content: (
        <ReorderableConfigGroup
          title="Points"
          items={pointItems}
          archivedItems={archivedPointTypes}
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          onDragStateChange={setIsDraggingConfigItem}
          getKey={(item) => item.id}
          getTitle={(item) => item.name}
          getSubtitle={(item) => item.icon}
          onSelect={(item) =>
            openEditModal({
              kind: "point",
              id: item.id,
              name: item.name,
              icon: item.icon,
              status: item.status,
            })
          }
          onReordered={handlePointReorder}
        />
      ),
    },
    {
      key: "tickets",
      label: "Tickets",
      icon: "#",
      content: (
        <ReorderableCatalogGroup
          title="Tickets"
          rows={ticketRows}
          emptyLabel="No tickets yet"
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          onDragStateChange={setIsDraggingConfigItem}
          onCategoryPress={(category) =>
            openEditModal({
              kind: "category",
              id: category.id,
              name: category.name,
              panelType: category.panelType,
              parentCategoryId: category.parentCategoryId,
              sortOrder: category.sortOrder,
              status: category.status,
            })
          }
          onItemPress={(item) =>
            openEditModal({
              kind: "ticket",
              id: item.id,
              name: item.name,
              pointTypeId: item.pointTypeId,
              costPoints: item.costPoints,
              categoryId: item.categoryId,
              rateLimitPolicy: item.rateLimitPolicy,
              sortOrder: item.sortOrder,
              status: item.status,
            })
          }
          archivedCategories={archivedTicketCategories}
          archivedItems={archivedTickets}
          formatArchivedTrailingText={(item) => `${item.costPoints} pt`}
          onReordered={handleTicketReorder}
        />
      ),
    },
    {
      key: "quests",
      label: "Quests",
      icon: "",
      content: (
        <ReorderableConfigGroup
          title="Quests"
          items={questItems}
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          onDragStateChange={setIsDraggingConfigItem}
          getKey={(item) => item.id}
          getTitle={(item) => item.name}
          getSubtitle={(item) =>
            `${describeQuestOwner(item.ownerScopeType, item.ownerScopeId)} · ${
              getQuestRewardLabel(item.assignedUnlockDefinitionId) ?? "No reward"
            }`
          }
          getTrailingText={(item) => describeQuestStateLabel(item.state)}
          onSelect={(item) =>
            openEditModal({
              kind: "quest",
              id: item.id,
              name: item.name,
              ownerScopeType: item.ownerScopeType,
              ownerScopeId: item.ownerScopeId,
              templateType: item.templateType,
              templateParams: item.templateParams,
              sourceType: item.sourceType,
              preferredTheme: item.preferredTheme,
              assignedUnlockDefinitionId: item.assignedUnlockDefinitionId,
              position: item.position,
              state: item.state,
            })
          }
          onReordered={handleQuestReorder}
        />
      ),
    },
    {
      key: "ai",
      label: "AI",
      icon: "A",
      content: (
        <ScrollView
          style={[styles.configTabScroll, { minHeight: configViewportHeight }]}
          contentContainerStyle={[styles.configTabScrollContent, { paddingBottom: bottomNavHeight + spacing.lg }]}
          showsVerticalScrollIndicator={false}
        >
          <Surface tone="sky">
            <SectionHeading title="AI profile" caption="Short tone hints for the character runtime." />
            <LabeledInput value={aiTone} onChangeText={setAiTone} placeholder="Tone hints" multiline />
            {characterOptions.length > 0 ? (
              <View style={styles.aiCharacterList}>
                {loadedEditable.children.map((child) => {
                  const selectedCharacterId =
                    childCharacterDrafts[child.id] ?? child.selectedCharacterId;
                  const characterDisplayName =
                    childCharacterNameDrafts[child.id] ??
                    child.characterDisplayName;
                  const selectedCharacter =
                    characterDefinitionById.get(selectedCharacterId) ?? null;

                  return (
                    <View key={child.id} style={styles.aiCharacterRow}>
                      <View style={styles.aiCharacterMeta}>
                        <Text style={styles.listTitle}>
                          {child.avatarEmoji} {child.name}
                        </Text>
                        <Text style={styles.listSubtitle}>
                          {selectedCharacter?.description ??
                            "Pick the guide for kid mode."}
                        </Text>
                      </View>
                      <SelectField
                        value={selectedCharacterId}
                        options={characterOptions}
                        onChange={(value) =>
                          setChildCharacterDrafts((current) => ({
                            ...current,
                            [child.id]: value,
                          }))
                        }
                      />
                      <LabeledInput
                        value={characterDisplayName}
                        onChangeText={(value) =>
                          setChildCharacterNameDrafts((current) => ({
                            ...current,
                            [child.id]: value,
                          }))
                        }
                        placeholder="Character name"
                      />
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.listSubtitle}>
                No character options are available yet.
              </Text>
            )}
            {aiProfileError ? (
              <Text style={styles.errorText}>{aiProfileError}</Text>
            ) : null}
            <AppButton
              label={aiProfilePending ? "Saving..." : "Save AI profile"}
              onPress={() => {
                void handleSaveAiProfile();
              }}
            />
          </Surface>
        </ScrollView>
      ),
    },
    {
      key: "world",
      label: "World",
      icon: "W",
      content: (
        <ScrollView
          style={[styles.configTabScroll, { minHeight: configViewportHeight }]}
          contentContainerStyle={[styles.configTabScrollContent, { paddingBottom: bottomNavHeight + spacing.lg }]}
          showsVerticalScrollIndicator={false}
        >
          <Surface tone="sand">
            <SectionHeading
              title="World parameters"
              caption="Live values that resolve at runtime in kid mode."
            />
            {worldParameterError ? (
              <Text style={styles.worldParameterError}>{worldParameterError}</Text>
            ) : null}
            {sharedWorldParameters.length > 0 ? (
              <View style={styles.worldParameterSection}>
                <Text style={styles.archivedSectionTitle}>Family shared</Text>
                {sharedWorldParameters.map((parameter) =>
                  renderWorldParameterField("family_shared", familyId, parameter),
                )}
              </View>
            ) : null}
            {childWorldParameters.length > 0
              ? loadedEditable.children.map((child) => (
                  <View key={child.id} style={styles.worldParameterSection}>
                    <Text style={styles.archivedSectionTitle}>{child.name}</Text>
                    {childWorldParameters.map((parameter) =>
                      renderWorldParameterField("child", child.id, parameter),
                    )}
                  </View>
                ))
              : null}
            {sharedWorldParameters.length === 0 && childWorldParameters.length === 0 ? (
              <Text style={styles.listSubtitle}>
                No parent-facing world parameters are authored yet.
              </Text>
            ) : null}
          </Surface>
        </ScrollView>
      ),
    },
  ];

  return (
    <View style={styles.configureSection}>
      <SegmentedPager
        tabs={configTabs}
        activeKey={activeTab}
        onChange={setActiveTab}
        scrollEnabled={!isDraggingConfigItem}
        pagerStyle={styles.configPager}
        tabBarContainerStyle={styles.configTabsContainer}
        tabBarContentStyle={styles.configTabsRow}
        tabStyle={styles.configTab}
        activeTabStyle={styles.configTabActive}
        tabLabelStyle={styles.configTabLabel}
        activeTabLabelStyle={styles.configTabLabelActive}
        pageInnerStyle={styles.configPageInner}
      />
      {showConfigureFab || showApplyChanges ? (
        <View style={[styles.configBottomControls, { bottom: configFabBottomOffset }]}>
          {showApplyChanges ? (
            <Pressable
              disabled={applyingConfigChanges}
              onPress={() => void onApplyChanges()}
              style={[
                styles.configureApplyButton,
                applyingConfigChanges ? styles.configureApplyButtonDisabled : null,
              ]}
            >
              <Text style={styles.configureApplyButtonLabel}>
                {applyingConfigChanges ? "Applying..." : "Apply changes"}
              </Text>
            </Pressable>
          ) : null}
          {showConfigureFab ? (
            <View style={styles.configFabAnchor}>
              <Pressable
                onPress={() => {
                  if (activeTab === "points") {
                    openCreateEditor("point");
                    setShowCreateChooser(false);
                    return;
                  }
                  if (activeTab === "quests") {
                    openCreateEditor("quest");
                    setShowCreateChooser(false);
                    return;
                  }
                  setShowCreateChooser((current) => !current);
                }}
                style={styles.configFab}
              >
                <Text style={styles.configFabLabel}>+</Text>
              </Pressable>

              {showCreateChooser ? (
                <View style={styles.configFabMenu}>
                  {createChoices.map((choice) => (
                    <Pressable
                      key={choice.key}
                      onPress={() => {
                        openCreateEditor(choice.key);
                        setShowCreateChooser(false);
                      }}
                      style={styles.configFabMenuItem}
                    >
                      <Text style={styles.configFabMenuLabel}>{choice.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <Modal visible={createOption !== null} transparent animationType="fade" onRequestClose={() => setCreateOption(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.createModalCard}>
            <Text style={styles.createModalTitle}>{createTitle}</Text>
            <ScrollView
              style={styles.editModalScroll}
              contentContainerStyle={styles.editModalContent}
              showsVerticalScrollIndicator={false}
            >
              {createOption ? renderEntityEditorFields(createOption, "create") : null}
            </ScrollView>
            <View style={styles.createModalActions}>
              <Pressable
                onPress={() => {
                  setCreateOption(null);
                  setCreateError(null);
                  resetEditorFields();
                }}
                style={styles.createModalSecondaryButton}
              >
                <Text style={styles.createModalSecondaryLabel}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCreateSubmit()}
                disabled={!editName.trim() || createPending}
                style={[
                  styles.createModalPrimaryButton,
                  !editName.trim() || createPending ? styles.createModalPrimaryButtonDisabled : null,
                ]}
              >
                <Text style={styles.createModalPrimaryLabel}>{createPending ? "Creating..." : "Create"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={editTarget !== null} transparent animationType="fade" onRequestClose={() => setEditTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.createModalCard}>
            <Text style={styles.createModalTitle}>
              {editTarget
                ? `Edit ${editTarget.kind === "point" ? "point" : editTarget.kind}`
                : "Edit"}
            </Text>
            <ScrollView
              style={styles.editModalScroll}
              contentContainerStyle={styles.editModalContent}
              showsVerticalScrollIndicator={false}
            >
              {editTarget ? renderEntityEditorFields(editTarget.kind, "edit") : null}
            </ScrollView>

            <View style={styles.createModalActions}>
              {editTarget ? (
                <Pressable
                  onPress={() => void handleEditStatusToggle()}
                  style={[
                    styles.editStatusButton,
                    editTarget.kind === "quest"
                      ? styles.editArchiveButton
                      : editTarget.status === "archived"
                        ? styles.editRestoreButton
                        : styles.editArchiveButton,
                  ]}
                >
                  <Text
                    style={[
                      styles.editStatusButtonLabel,
                      editTarget.kind === "quest"
                        ? styles.editArchiveButtonLabel
                        : editTarget.status === "archived"
                          ? styles.editRestoreButtonLabel
                          : styles.editArchiveButtonLabel,
                    ]}
                  >
                    {editTarget.kind === "quest"
                      ? "Cancel quest"
                      : editTarget.status === "archived"
                        ? "Restore"
                        : "Archive"}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  setEditTarget(null);
                  setEditName("");
                  setEditError(null);
                }}
                style={styles.createModalSecondaryButton}
              >
                <Text style={styles.createModalSecondaryLabel}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleEditSubmit()}
                disabled={!editName.trim() || editPending}
                style={[
                  styles.createModalPrimaryButton,
                  !editName.trim() || editPending ? styles.createModalPrimaryButtonDisabled : null,
                ]}
              >
                <Text style={styles.createModalPrimaryLabel}>{editPending ? "Saving..." : "Save"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ParentShell({ familyId }: { familyId: string }) {
  const { signOut } = useClerk();
  const insets = useSafeAreaInsets();
  const recordKidSessionOpen = useMutation(api.events.recordKidSessionOpen);
  const publishDraft = useMutation(api.config.publishDraft);
  const viewer = useQuery(api.families.viewerState, {});
  const [parentView, setParentView] = useState<"add" | "configure" | "more">("add");
  const [shellMode, setShellMode] = useState<ShellModeState>({ kind: "parent" });
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [isHydratingShellMode, setIsHydratingShellMode] = useState(true);
  const [hasConfigPendingChanges, setHasConfigPendingChanges] = useState(false);
  const [applyingConfigChanges, setApplyingConfigChanges] = useState(false);
  const bottomNavHeight = parentBottomNavBaseHeight + insets.bottom;

  useEffect(() => {
    let cancelled = false;

    void readPersistedShellMode()
      .then((persistedState) => {
        if (!cancelled) {
          setShellMode(persistedState);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsHydratingShellMode(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isHydratingShellMode) {
      return;
    }

    void persistShellMode(shellMode);
  }, [isHydratingShellMode, shellMode]);

  if (!viewer?.membership) {
    return <BootstrapFamilyScreen />;
  }

  if (isHydratingShellMode) {
    return <LoadingScreen label="Restoring app mode..." />;
  }

  if (shellMode.kind === "kid") {
    return (
      <KidModeShell
        familyId={familyId}
        childId={shellMode.childId}
        onExit={() => setShellMode({ kind: "parent" })}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar style="dark" />
      <View style={styles.screenBody}>
        <View
          pointerEvents={parentView === "add" ? "auto" : "none"}
          style={[styles.parentViewPane, parentView === "add" ? styles.parentViewPaneActive : styles.parentViewPaneHidden]}
        >
          <ParentAddScreen
            familyId={familyId}
            selectedChildId={selectedChildId}
            onSelectChildId={setSelectedChildId}
            bottomNavOffset={bottomNavHeight}
          />
        </View>

        <View
          pointerEvents={parentView === "configure" ? "auto" : "none"}
          style={[
            styles.parentViewPane,
            parentView === "configure" ? styles.parentViewPaneActive : styles.parentViewPaneHidden,
          ]}
        >
          <View style={styles.configurePane}>
            <ParentScreenHeader title="Configure" />
            <ConfigSection
              familyId={familyId}
              setHasPendingChanges={setHasConfigPendingChanges}
              bottomNavHeight={bottomNavHeight}
              showApplyChanges={hasConfigPendingChanges}
              applyingConfigChanges={applyingConfigChanges}
              onApplyChanges={async () => {
                setApplyingConfigChanges(true);
                try {
                  await publishDraft({ familyId });
                } finally {
                  setApplyingConfigChanges(false);
                }
              }}
            />
          </View>
        </View>

        <View
          pointerEvents={parentView === "more" ? "auto" : "none"}
          style={[styles.parentViewPane, parentView === "more" ? styles.parentViewPaneActive : styles.parentViewPaneHidden]}
        >
          <MoreSection
            familyId={familyId}
            selectedChildId={selectedChildId}
            bottomNavHeight={bottomNavHeight}
            onEnterKidMode={async () => {
              if (!selectedChildId) {
                return;
              }
              await recordKidSessionOpen({ familyId, childId: selectedChildId });
              setShellMode({ kind: "kid", childId: selectedChildId });
            }}
            onSignOut={signOut}
          />
        </View>

        <View style={[styles.bottomNav, { paddingBottom: insets.bottom + spacing.sm }]}>
          {[
            { key: "add" as const, icon: "+", label: "Add" },
            { key: "configure" as const, icon: "#", label: "Configure" },
            { key: "more" as const, icon: "=", label: "More" },
          ].map((item) => {
            const active = item.key === parentView;
            return (
              <Pressable
                key={item.key}
                onPress={() => setParentView(item.key)}
                style={[styles.bottomNavItem, active ? styles.bottomNavItemActive : null]}
              >
                <Text style={styles.bottomNavIcon}>{item.icon}</Text>
                <Text style={[styles.bottomNavLabel, active ? styles.bottomNavLabelActive : null]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

function LoadingSurface({ label }: { label: string }) {
  return (
    <Surface tone="paper">
      <Text style={styles.listSubtitle}>{label}</Text>
    </Surface>
  );
}

function LoadingScreen({ label }: { label: string }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <LoadingSurface label={label} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ConfigGroup({
  title,
  value,
  onChangeText,
  placeholder,
  onSubmit,
  items,
  extraValue,
  onExtraValueChange,
  extraPlaceholder,
}: {
  title: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  onSubmit: () => Promise<void>;
  items: Array<{ id: string; title: string; subtitle?: string; action?: () => Promise<unknown> }>;
  extraValue?: string;
  onExtraValueChange?: (value: string) => void;
  extraPlaceholder?: string;
}) {
  return (
    <Surface tone="paper">
      <SectionHeading title={title} caption="Draft edit" />
      <LabeledInput value={value} onChangeText={onChangeText} placeholder={placeholder} />
      {extraValue !== undefined && onExtraValueChange ? (
        <LabeledInput
          value={extraValue}
          onChangeText={onExtraValueChange}
          placeholder={extraPlaceholder ?? ""}
          keyboardType="number-pad"
        />
      ) : null}
      <AppButton label={`Add ${title.toLowerCase()}`} onPress={() => void onSubmit()} />
      <View style={styles.list}>
        {items.map((item) => (
          <View key={item.id} style={styles.listRow}>
            <View style={{ gap: 2, flex: 1 }}>
              <Text style={styles.listTitle}>{item.title}</Text>
              {item.subtitle ? <Text style={styles.listSubtitle}>{item.subtitle}</Text> : null}
            </View>
            {item.action ? <AppButton label="Archive" tone="ghost" onPress={() => void item.action?.()} /> : null}
          </View>
        ))}
      </View>
    </Surface>
  );
}

function ConfigListGroup({
  title,
  items,
}: {
  title: string;
  items: Array<{
    id: string;
    title: string;
    subtitle?: string;
    onSelect?: () => void;
    trailingText?: string;
  }>;
}) {
  return (
    <Surface tone="paper">
      <SectionHeading title={title} caption="Draft edit" />
      <View style={styles.list}>
        {items.map((item) => (
          <View key={item.id} style={styles.listRow}>
            <Pressable
              onPress={item.onSelect}
              disabled={!item.onSelect}
              style={({ pressed }) => [
                styles.configListItemPressable,
                item.trailingText ? styles.configListItemPressableWithTrailing : null,
                pressed ? styles.configListItemPressed : null,
              ]}
            >
              <View style={{ gap: 2, flex: 1 }}>
                <Text style={styles.listTitle}>{item.title}</Text>
                {item.subtitle ? <Text style={styles.listSubtitle}>{item.subtitle}</Text> : null}
              </View>
              {item.trailingText ? <Text style={styles.configListTrailingText}>{item.trailingText}</Text> : null}
            </Pressable>
          </View>
        ))}
      </View>
    </Surface>
  );
}

function InlineArchivedSection({
  title = "Archived",
  items,
}: {
  title?: string;
  items: Array<{
    id: string;
    title: string;
    subtitle?: string;
    trailingText?: string;
    onSelect?: () => void;
  }>;
}) {
  if (!items.length) {
    return null;
  }

  return (
    <View style={styles.archivedSection}>
      <Text style={styles.archivedSectionTitle}>{title}</Text>
      <View style={styles.list}>
        {items.map((item) => (
          <View key={item.id} style={styles.listRow}>
            <Pressable
              onPress={item.onSelect}
              disabled={!item.onSelect}
              style={({ pressed }) => [
                styles.configListItemPressable,
                item.trailingText ? styles.configListItemPressableWithTrailing : null,
                pressed ? styles.configListItemPressed : null,
              ]}
            >
              <View style={{ gap: 2, flex: 1 }}>
                <Text style={styles.listTitle}>{item.title}</Text>
                <Text style={styles.listSubtitle}>{item.subtitle ?? "Archived"}</Text>
              </View>
              {item.trailingText ? <Text style={styles.configListTrailingText}>{item.trailingText}</Text> : null}
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

function ReorderableConfigGroup<T>({
  title,
  items,
  archivedItems = [],
  getKey,
  getTitle,
  getSubtitle,
  getTrailingText,
  onSelect,
  onReordered,
  onDragStateChange,
  bottomInset = 0,
  minHeight = 360,
}: {
  title: string;
  items: T[];
  archivedItems?: T[];
  getKey: (item: T) => string;
  getTitle: (item: T) => string;
  getSubtitle?: (item: T) => string | undefined;
  getTrailingText?: (item: T) => string | undefined;
  onSelect: (item: T) => void;
  onReordered: (fromIndex: number, toIndex: number) => Promise<void>;
  onDragStateChange?: (isDragging: boolean) => void;
  bottomInset?: number;
  minHeight?: number;
}) {
  const listHeight = Math.max(180, minHeight - 72);

  return (
    <View style={[styles.reorderGroupSurface, { minHeight }]}>
      <SectionHeading title={title} caption="Long press and drag to reorder." />
      <DragList
        data={items}
        keyExtractor={(item) => getKey(item)}
        containerStyle={{ flex: 1, minHeight: 1, height: listHeight }}
        style={styles.reorderList}
        nestedScrollEnabled
        contentContainerStyle={[styles.list, { paddingBottom: bottomInset }]}
        onDragBegin={() => onDragStateChange?.(true)}
        onDragEnd={() => onDragStateChange?.(false)}
        onReordered={onReordered}
        ListEmptyComponent={<Text style={styles.listSubtitle}>No items yet.</Text>}
        ListFooterComponent={
          archivedItems.length ? (
            <InlineArchivedSection
              items={archivedItems.map((item) => ({
                id: `archived-${getKey(item)}`,
                title: getTitle(item),
                subtitle: getSubtitle?.(item),
                trailingText: getTrailingText?.(item),
                onSelect: () => onSelect(item),
              }))}
            />
          ) : null
        }
        renderItem={({ item, onDragStart, onDragEnd, isActive }: DragListRenderItemInfo<T>) => (
          <Pressable
            onPress={() => onSelect(item)}
            onLongPress={onDragStart}
            onPressOut={() => {
              onDragEnd();
            }}
            delayLongPress={180}
            style={[
              styles.reorderableRow,
              isActive ? styles.reorderableRowActive : null,
            ]}
          >
            <View style={styles.reorderableRowCopy}>
              <Text style={styles.listTitle}>{getTitle(item)}</Text>
              {getSubtitle?.(item) ? (
                <Text style={styles.listSubtitle}>{getSubtitle(item)}</Text>
              ) : null}
            </View>
            {getTrailingText?.(item) ? (
              <View style={styles.configRowMeta}>
                <Text style={styles.configListTrailingText}>
                  {getTrailingText(item)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}

function ReorderableCatalogGroup<TItem extends { id: string; name: string }>({
  title,
  rows,
  emptyLabel,
  archivedCategories = [],
  archivedItems = [],
  formatArchivedTrailingText,
  onCategoryPress,
  onItemPress,
  onReordered,
  onDragStateChange,
  bottomInset = 0,
  minHeight = 360,
}: {
  title: string;
  rows: Array<CatalogListRow<TItem>>;
  emptyLabel: string;
  archivedCategories?: CatalogCategory[];
  archivedItems?: TItem[];
  formatArchivedTrailingText: (item: TItem) => string;
  onCategoryPress: (category: CatalogCategory) => void;
  onItemPress: (item: TItem) => void;
  onReordered: (fromIndex: number, toIndex: number) => Promise<void>;
  onDragStateChange?: (isDragging: boolean) => void;
  bottomInset?: number;
  minHeight?: number;
}) {
  const listHeight = Math.max(180, minHeight - 72);

  return (
    <View style={[styles.reorderGroupSurface, { minHeight }]}>
      <SectionHeading title={title} caption="Long press an item and drag to reorder." />
      <DragList
        data={rows}
        keyExtractor={(row) => row.id}
        containerStyle={{ flex: 1, minHeight: 1, height: listHeight }}
        style={styles.reorderList}
        nestedScrollEnabled
        contentContainerStyle={[styles.list, { paddingBottom: bottomInset }]}
        onDragBegin={() => onDragStateChange?.(true)}
        onDragEnd={() => onDragStateChange?.(false)}
        onReordered={onReordered}
        ListFooterComponent={
          archivedCategories.length || archivedItems.length ? (
            <InlineArchivedSection
              items={[
                ...archivedCategories.map((category) => ({
                  id: `archived-category-${category.id}`,
                  title: category.name,
                  subtitle: "Archived category",
                  onSelect: () => onCategoryPress(category),
                })),
                ...archivedItems.map((item) => ({
                  id: `archived-item-${item.id}`,
                  title: item.name,
                  subtitle: "Archived",
                  trailingText: formatArchivedTrailingText(item),
                  onSelect: () => onItemPress(item),
                })),
              ]}
            />
          ) : null
        }
        renderItem={({ item, onDragStart, onDragEnd, isActive }: DragListRenderItemInfo<CatalogListRow<TItem>>) => {
          if (item.kind === "bucket") {
            return (
              <View style={styles.categoryHeaderRow}>
                <Text style={styles.categoryHeaderLabel}>{rows.length === 1 ? emptyLabel : item.label}</Text>
              </View>
            );
          }

          if (item.kind === "category") {
            return (
              <Pressable onPress={() => onCategoryPress(item.category)} style={styles.categoryHeaderRow}>
                <Text style={styles.categoryHeaderLabel}>{item.category.name}</Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              onPress={() => onItemPress(item.item)}
              onLongPress={onDragStart}
              onPressOut={() => {
                onDragEnd();
              }}
              delayLongPress={180}
              style={[
                styles.reorderableRow,
                styles.reorderableCatalogRow,
                isActive ? styles.reorderableRowActive : null,
              ]}
            >
              <Text style={styles.listTitle}>{item.item.name}</Text>
              <View style={styles.configRowMeta}>
                <Text style={styles.configListTrailingText}>{item.trailingText}</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function SelectField({
  value,
  options,
  onChange,
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const fieldRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [menuFrame, setMenuFrame] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const selectedOption = options.find((option) => option.value === value);
  const window = Dimensions.get("window");
  const estimatedMenuHeight = Math.min(window.height - spacing.lg * 2, options.length * 46 + 8);
  const menuWidth = Math.min(Math.max(menuFrame.width, 160), window.width - spacing.lg * 2);
  const menuLeft = Math.min(Math.max(spacing.lg, menuFrame.x), window.width - menuWidth - spacing.lg);
  const menuTop =
    menuFrame.y + menuFrame.height + 8 + estimatedMenuHeight > window.height - spacing.lg
      ? Math.max(spacing.lg, menuFrame.y - estimatedMenuHeight - 8)
      : menuFrame.y + menuFrame.height + 8;

  function toggleMenu() {
    if (open) {
      setOpen(false);
      return;
    }

    fieldRef.current?.measureInWindow((x, y, width, height) => {
      setMenuFrame({ x, y, width, height });
      setOpen(true);
    });
  }

  return (
    <View ref={fieldRef} collapsable={false} style={styles.selectField}>
      <Pressable onPress={toggleMenu} style={styles.selectTrigger}>
        <Text style={styles.selectTriggerLabel}>{selectedOption?.label ?? "Select"}</Text>
        <Text style={styles.selectTriggerChevron}>{open ? "−" : "+"}</Text>
      </Pressable>
      {open ? (
        <Modal transparent animationType="none" visible onRequestClose={() => setOpen(false)}>
          <View style={styles.selectOverlayRoot}>
            <Pressable style={styles.selectOverlayBackdrop} onPress={() => setOpen(false)} />
            <View style={[styles.selectMenu, { top: menuTop, left: menuLeft, width: menuWidth }]}>
              {options.map((option) => {
                const active = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    style={[styles.selectMenuItem, active ? styles.selectMenuItemActive : null]}
                  >
                    <Text style={[styles.selectMenuItemLabel, active ? styles.selectMenuItemLabelActive : null]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function StepperField({
  value,
  onChange,
  min = 0,
  step = 1,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
}) {
  const [draftValue, setDraftValue] = useState(String(value));

  useEffect(() => {
    setDraftValue(String(value));
  }, [value]);

  function commitDraft(nextValue: string) {
    if (!nextValue.trim()) {
      setDraftValue(String(Math.max(min, value)));
      return;
    }

    const parsed = Number.parseInt(nextValue, 10);
    if (!Number.isFinite(parsed)) {
      setDraftValue(String(Math.max(min, value)));
      return;
    }

    const normalized = Math.max(min, parsed);
    setDraftValue(String(normalized));
    if (normalized !== value) {
      onChange(normalized);
    }
  }

  return (
    <View style={styles.stepperField}>
      <Pressable onPress={() => onChange(Math.max(min, value - step))} style={styles.stepperButton}>
        <Text style={styles.stepperButtonLabel}>−</Text>
      </Pressable>
      <TextInput
        value={draftValue}
        onChangeText={(text) => {
          const digitsOnly = text.replace(/[^0-9]/g, "");
          setDraftValue(digitsOnly);
        }}
        onBlur={() => commitDraft(draftValue)}
        onSubmitEditing={() => commitDraft(draftValue)}
        keyboardType="number-pad"
        returnKeyType="done"
        selectTextOnFocus
        style={styles.stepperInput}
      />
      <Pressable onPress={() => onChange(value + step)} style={styles.stepperButton}>
        <Text style={styles.stepperButtonLabel}>+</Text>
      </Pressable>
    </View>
  );
}

function CheckboxField({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      style={[styles.checkboxField, !checked ? styles.checkboxFieldDimmed : null]}
    >
      <View style={[styles.checkboxBox, checked ? styles.checkboxBoxChecked : null]}>
        {checked ? <Text style={styles.checkboxCheck}>✓</Text> : null}
      </View>
      <Text style={[styles.checkboxLabel, !checked ? styles.checkboxLabelDimmed : null]}>{label}</Text>
    </Pressable>
  );
}

function LabeledInput({
  value,
  onChangeText,
  placeholder,
  multiline = false,
  secureTextEntry = false,
  keyboardType,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "number-pad";
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      multiline={multiline}
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType}
      style={[styles.input, multiline ? styles.textArea : null]}
      placeholderTextColor={colors.inkSoft}
    />
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active ? styles.chipActive : null]}>
      <Text style={[styles.chipLabel, active ? styles.chipLabelActive : null]}>{label}</Text>
    </Pressable>
  );
}

export function NativeShell({ signInStrategy }: { signInStrategy: string | null }) {
  const viewer = useQuery(api.families.viewerState, {});

  return (
    <>
      <StatusBar style="dark" />
      <ClerkLoading>
        <LoadingScreen label="Loading account session..." />
      </ClerkLoading>
      <ClerkLoaded>
        <SignedOut>
          <SignInScreen signInStrategy={signInStrategy} />
        </SignedOut>
        <SignedIn>
          {!viewer ? (
            <LoadingScreen label="Checking family access..." />
          ) : viewer.membership ? (
            <ParentShell familyId={viewer.membership.familyId} />
          ) : (
            <SafeAreaView style={styles.safeArea}>
              <ScrollView contentContainerStyle={styles.content}>
                <BootstrapFamilyScreen />
              </ScrollView>
            </SafeAreaView>
          )}
        </SignedIn>
      </ClerkLoaded>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f4efe4",
  },
  content: {
    flexGrow: 1,
    padding: parentScreenHorizontalPadding,
    gap: spacing.md,
  },
  screenBody: {
    flex: 1,
  },
  parentViewPane: {
    ...StyleSheet.absoluteFillObject,
  },
  parentViewPaneActive: {
    opacity: 1,
    zIndex: 1,
  },
  parentViewPaneHidden: {
    opacity: 0,
    zIndex: 0,
  },
  configurePane: {
    flex: 1,
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  configureApplyButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  configureApplyButtonDisabled: {
    opacity: 0.65,
  },
  configureApplyButtonLabel: {
    color: colors.paperStrong,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  sectionStack: {
    gap: spacing.md,
  },
  headerBar: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  headerTitle: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "800",
  },
  headerSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
  },
  tabRow: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
  },
  tabScrollContent: {
    paddingVertical: spacing.xs,
  },
  tabButton: {
    height: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    alignItems: "center",
    alignSelf: "flex-start",
    justifyContent: "center",
  },
  tabButtonActive: {
    backgroundColor: colors.sun,
  },
  tabLabel: {
    color: colors.inkSoft,
    fontWeight: "700",
  },
  tabLabelActive: {
    color: colors.ink,
  },
  badgeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  mutedCopy: {
    color: colors.inkSoft,
    lineHeight: 22,
    fontSize: typography.body.fontSize,
  },
  errorText: {
    color: colors.danger,
    fontWeight: "700",
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.paperStrong,
    color: colors.ink,
    minHeight: 48,
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: "top",
  },
  cardGrid: {
    gap: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  listRow: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  configListItemPressable: {
    flex: 1,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  configListItemPressableWithTrailing: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  configListItemPressed: {
    opacity: 0.72,
  },
  configListTrailingText: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
    flexShrink: 0,
  },
  archivedSection: {
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  archivedSectionTitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  reorderableRow: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  reorderGroupSurface: {
    flex: 1,
    minHeight: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    gap: spacing.md,
  },
  reorderList: {
    flex: 1,
  },
  reorderableCatalogRow: {
    marginLeft: spacing.md,
  },
  reorderableRowActive: {
    backgroundColor: colors.sky,
    ...shadows.card,
  },
  reorderableRowCopy: {
    flex: 1,
    gap: 2,
  },
  configRowMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexShrink: 0,
  },
  categoryHeaderRow: {
    minHeight: 38,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    justifyContent: "center",
  },
  categoryHeaderLabel: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  listTitle: {
    color: colors.ink,
    fontWeight: "700",
    fontSize: typography.body.fontSize,
  },
  listSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
  },
  questLaneGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  questLaneCard: {
    minWidth: 128,
    flexGrow: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    padding: spacing.md,
    gap: 4,
  },
  questLaneLabel: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  questLaneValue: {
    color: colors.ink,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: "900",
    letterSpacing: -0.4,
  },
  questLaneCaption: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  questBoardSectionList: {
    gap: spacing.lg,
  },
  questBoardSection: {
    gap: spacing.sm,
  },
  questBoardSectionTitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  questBoardCardList: {
    gap: spacing.sm,
  },
  questBoardCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    padding: spacing.md,
    gap: 6,
  },
  questBoardBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  questBoardBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
  },
  questBoardStateBadge: {
    backgroundColor: colors.sky,
  },
  questBoardBadgeLabel: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  questBoardStateBadgeLabel: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  questBoardRewardText: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  aiCharacterList: {
    gap: spacing.md,
  },
  aiCharacterRow: {
    gap: spacing.sm,
  },
  aiCharacterMeta: {
    gap: 2,
  },
  selectionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  selectField: {
    gap: spacing.sm,
  },
  selectTrigger: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  selectTriggerLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "600",
    flex: 1,
  },
  selectTriggerChevron: {
    color: colors.inkSoft,
    fontSize: 18,
    fontWeight: "700",
  },
  selectOverlayRoot: {
    ...StyleSheet.absoluteFillObject,
  },
  selectOverlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  selectMenu: {
    position: "absolute",
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    overflow: "hidden",
    zIndex: 41,
    ...shadows.card,
  },
  selectMenuItem: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  selectMenuItemActive: {
    backgroundColor: colors.sky,
  },
  selectMenuItemLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "600",
  },
  selectMenuItemLabelActive: {
    fontWeight: "700",
  },
  rateLimitInlineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  pointFieldRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  pointFieldSelectWrap: {
    flex: 1,
  },
  pointFieldValueWrap: {
    width: 140,
  },
  checkboxField: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  checkboxFieldDimmed: {
    opacity: 0.56,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxBoxChecked: {
    backgroundColor: colors.sky,
    borderColor: colors.sky,
  },
  checkboxCheck: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 14,
  },
  checkboxLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "600",
  },
  checkboxLabelDimmed: {
    color: colors.inkSoft,
  },
  rateLimitStepperWrap: {
    flex: 1,
  },
  rateLimitSlash: {
    color: colors.inkSoft,
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
    lineHeight: typography.heading.fontSize,
  },
  rateLimitUnitWrap: {
    width: 132,
  },
  stepperField: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    flexDirection: "row",
    alignItems: "center",
  },
  stepperButton: {
    width: 40,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  stepperButtonLabel: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 24,
  },
  stepperValue: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  stepperValueLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  stepperInput: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    textAlign: "center",
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
    paddingHorizontal: spacing.sm,
  },
  requestCard: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    padding: spacing.md,
    backgroundColor: colors.paperStrong,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  chip: {
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipActive: {
    backgroundColor: colors.sky,
  },
  chipLabel: {
    color: colors.inkSoft,
    fontWeight: "700",
  },
  chipLabelActive: {
    color: colors.ink,
  },
  messageLine: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    lineHeight: 22,
    fontWeight: "600",
  },
  configureSection: {
    flex: 1,
  },
  configTabScroll: {
    flex: 1,
  },
  configTabScrollContent: {
    flexGrow: 1,
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  worldParameterSection: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  worldParameterField: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paperStrong,
  },
  worldParameterFieldHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  worldParameterFieldLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
    flex: 1,
  },
  worldParameterError: {
    color: colors.danger,
    fontWeight: "700",
  },
  worldParameterImageStack: {
    gap: spacing.sm,
  },
  worldParameterImagePreviewStack: {
    gap: spacing.xs,
  },
  worldParameterImagePreview: {
    width: 120,
    height: 120,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  worldParameterImageMeta: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
  },
  configPager: {
    flex: 1,
    gap: spacing.md,
  },
  configTabsContainer: {
    paddingHorizontal: parentScreenHorizontalPadding,
    paddingBottom: spacing.xs,
  },
  configTabsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  configTab: {
    minWidth: 0,
  },
  configTabActive: {},
  configTabLabel: {},
  configTabLabelActive: {},
  configPageInner: {
    flex: 1,
    paddingHorizontal: parentScreenHorizontalPadding,
  },
  configBottomControls: {
    position: "absolute",
    left: parentScreenHorizontalPadding,
    right: spacing.lg,
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: spacing.sm,
    zIndex: 12,
  },
  configFab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.sun,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.card,
  },
  configFabAnchor: {
    position: "relative",
    alignItems: "flex-end",
  },
  configFabLabel: {
    color: colors.ink,
    fontSize: 34,
    lineHeight: 34,
    fontWeight: "700",
  },
  configFabMenu: {
    position: "absolute",
    right: 0,
    bottom: 70,
    gap: spacing.sm,
    zIndex: 12,
    alignItems: "flex-end",
  },
  configFabMenuItem: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...shadows.card,
  },
  configFabMenuLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(32, 48, 66, 0.22)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  createModalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "88%",
    borderRadius: radii.lg,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  createModalTitle: {
    color: colors.ink,
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
  },
  editModalScroll: {
    maxHeight: 480,
  },
  editModalContent: {
    gap: spacing.md,
  },
  editFieldStack: {
    gap: spacing.xs,
  },
  editFieldLabel: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  createModalActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  editStatusButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.paper,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  editStatusButtonLabel: {
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  editArchiveButton: {
    borderWidth: 1,
    borderColor: colors.danger,
  },
  editArchiveButtonLabel: {
    color: colors.danger,
  },
  editRestoreButton: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.sky,
  },
  editRestoreButtonLabel: {
    color: colors.ink,
  },
  createModalSecondaryButton: {
    flex: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    alignItems: "center",
  },
  createModalSecondaryLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  createModalPrimaryButton: {
    flex: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.sun,
    paddingVertical: 12,
    alignItems: "center",
  },
  createModalPrimaryButtonDisabled: {
    opacity: 0.5,
  },
  createModalPrimaryLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  moreStack: {
    flex: 1,
  },
  moreMenuGrid: {
    flexDirection: "column",
    gap: spacing.md,
  },
  moreMenuCard: {
    width: "100%",
    minHeight: 88,
    borderRadius: radii.lg,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: spacing.xs,
    flexDirection: "row",
    alignItems: "center",
    ...shadows.card,
  },
  moreMenuIcon: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 24,
  },
  moreMenuText: {
    flex: 1,
    gap: 2,
  },
  moreMenuTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  moreMenuSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "500",
    lineHeight: 18,
  },
  bottomNav: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: "#d0d0d0",
    borderTopWidth: 1,
    borderTopColor: "#c3c3c3",
    elevation: 20,
  },
  bottomNavItem: {
    minWidth: 78,
    alignItems: "center",
    gap: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.lg,
  },
  bottomNavItemActive: {
    backgroundColor: "#f7ad2f",
  },
  bottomNavIcon: {
    color: "#111111",
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 28,
  },
  bottomNavLabel: {
    color: "#111111",
    fontSize: 12,
    fontWeight: "500",
  },
  bottomNavLabelActive: {
    fontWeight: "700",
  },
});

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
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import {
  Dimensions,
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
import { GameWorldRenderer, WorldMap } from "@repo/game-world-renderer-react";
import type { ActionDefinition, CatalogCategory, PointType, PreparedMessage, QuestDefinition, TicketDefinition } from "@repo/domain";
import { AppButton, Pill, SectionHeading, Surface } from "@repo/ui-native";

import { ParentAddScreen } from "./parent-add-screen";
import { ParentScreenHeader, ParentScreenInset, parentScreenHorizontalPadding } from "./parent-screen-layout";
import { SegmentedPager, type SegmentedPagerTab } from "./segmented-pager";

type ParentSection = "dashboard" | "approvals" | "history" | "config" | "family";
type KidPanel = "actions" | "points" | "quests" | "tickets";
type ShellModeState = { kind: "parent" } | { kind: "kid"; childId: string };

const parentSections: ParentSection[] = ["dashboard", "approvals", "history", "config", "family"];
const shellModeStorageKey = "native-shell-mode";
const parentBottomNavBaseHeight = 58;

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

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function sumPoints(balanceMap: Record<string, number> | undefined) {
  return Object.values(balanceMap ?? {}).reduce((sum, value) => sum + value, 0);
}

type MessageRenderHome = {
  child: { name: string };
  activeQuests: { questDefinitionId: string }[];
  pointTypes: { id: string; name: string }[];
  todayPointsSummary: {
    total: number;
    byPointType: {
      pointTypeId: string;
      pointTypeName: string;
      amount: number;
    }[];
    featured: {
      pointTypeName: string;
      amount: number;
    } | null;
  };
};

function formatList(items: string[]) {
  if (items.length <= 1) {
    return items[0] ?? "0 points";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function formatPointsBreakdownToday(home: MessageRenderHome) {
  const entries = home.todayPointsSummary.byPointType.map(
    (entry) => `${entry.amount} ${entry.pointTypeName}`,
  );
  return formatList(entries);
}

function resolveMessageLine(
  line: PreparedMessage["lines"][number],
  home: MessageRenderHome,
) {
  const parts = line.parts ?? [];
  if (!parts.length) {
    return line.text;
  }
  return parts
    .map((part) => {
      if (part.type === "text") {
        return part.text;
      }
      switch (part.key) {
        case "child_name":
          return home.child.name;
        case "active_quest_count":
          return String(home.activeQuests.length);
        case "total_points_today":
          return String(home.todayPointsSummary.total);
        case "points_breakdown_today":
          return formatPointsBreakdownToday(home);
        case "featured_point_amount_today":
          return String(home.todayPointsSummary.featured?.amount ?? 0);
        case "featured_point_type_name_today":
          return home.todayPointsSummary.featured?.pointTypeName ?? "points";
        default:
          return "";
      }
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function getPointTypeLabel(home: MessageRenderHome, pointTypeId: string) {
  return home.pointTypes.find((pointType) => pointType.id === pointTypeId)?.name ?? pointTypeId;
}

function textMap(entries: Array<{ slotKey: string; value: string | number | boolean | string[] }> | undefined) {
  return Object.fromEntries(
    (entries ?? []).filter((entry): entry is { slotKey: string; value: string | boolean } =>
      typeof entry.value === "string" || typeof entry.value === "boolean",
    ).map((entry) => [entry.slotKey, entry.value]),
  );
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
        <SectionHeading title="Active quests" caption="Published personal and family-shared quests." />
        <View style={styles.list}>
          {dashboard.activeQuests.map((quest) => (
            <View key={`${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questDefinitionId}`} style={styles.listRow}>
              <View style={{ gap: 2, flex: 1 }}>
                <Text style={styles.listTitle}>{quest.questName}</Text>
                <Text style={styles.listSubtitle}>{quest.progressLabel}</Text>
              </View>
              <Pill text={quest.scale} />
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
}: {
  familyId: string;
  setHasPendingChanges: Dispatch<SetStateAction<boolean>>;
  bottomNavHeight: number;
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
      }
    | {
        kind: "point";
        id: string;
        name: string;
        icon: string;
      }
    | {
        kind: "action";
        id: string;
        name: string;
        pointTypeId: string;
        pointsAwarded: number;
        categoryId: string | null;
        tags: string[];
        rateLimitPolicy: unknown;
        dashboardVisibility: string;
        sortOrder: number;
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
      }
    | {
        kind: "quest";
        id: string;
        name: string;
        scopeType: "child" | "family_shared";
        templateType: string;
        templateParams: unknown;
        scale: "small" | "medium" | "large";
        sourceType: "parent_created" | "system_generated_default";
        preferredTheme: string | null;
        sortOrder: number;
      };
  const data = useQuery(api.config.editorState, { familyId });
  const upsertPointType = useMutation(api.config.upsertPointType);
  const upsertCategory = useMutation(api.config.upsertCategory);
  const upsertAction = useMutation(api.config.upsertActionDefinition);
  const upsertTicket = useMutation(api.config.upsertTicketDefinition);
  const upsertQuest = useMutation(api.config.upsertQuestDefinition);
  const reorderConfigEntities = useMutation(api.config.reorderConfigEntities);
  const saveAiProfile = useMutation(api.config.saveAiProfile);
  const saveWorldProfile = useMutation(api.config.saveWorldProfile);
  const archiveEntity = useMutation(api.config.archiveConfigEntity);
  const [activeTab, setActiveTab] = useState<ConfigTab>("actions");
  const [questTarget, setQuestTarget] = useState("5");
  const [aiTone, setAiTone] = useState("funny, calm");
  const [worldPrefs, setWorldPrefs] = useState("mint garden, tiny carnival prizes");
  const [showCreateChooser, setShowCreateChooser] = useState(false);
  const [createOption, setCreateOption] = useState<CreateOption | null>(null);
  const [createName, setCreateName] = useState("");
  const [createPending, setCreatePending] = useState(false);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editName, setEditName] = useState("");
  const [editIcon, setEditIcon] = useState("");
  const [editPointTypeId, setEditPointTypeId] = useState("");
  const [editCategoryId, setEditCategoryId] = useState<string>("none");
  const [editValueText, setEditValueText] = useState("");
  const [editTagsText, setEditTagsText] = useState("");
  const [editRateLimitText, setEditRateLimitText] = useState("");
  const [editDashboardVisibility, setEditDashboardVisibility] = useState("");
  const [editScopeType, setEditScopeType] = useState<"child" | "family_shared">("child");
  const [editTemplateType, setEditTemplateType] = useState("");
  const [editTemplateParamsText, setEditTemplateParamsText] = useState("");
  const [editScale, setEditScale] = useState<"small" | "medium" | "large">("small");
  const [editSourceType, setEditSourceType] = useState<"parent_created" | "system_generated_default">(
    "parent_created",
  );
  const [editPreferredTheme, setEditPreferredTheme] = useState("");
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [actionRowsOverride, setActionRowsOverride] = useState<Array<CatalogListRow<ActionDefinition>> | null>(null);
  const [ticketRowsOverride, setTicketRowsOverride] = useState<Array<CatalogListRow<TicketDefinition>> | null>(null);
  const [pointItemsOverride, setPointItemsOverride] = useState<PointType[] | null>(null);
  const [questItemsOverride, setQuestItemsOverride] = useState<QuestDefinition[] | null>(null);
  const hasPendingChanges = data ? data.editable.configVersion.id !== data.publishedConfigVersionId : false;
  const editable = data?.editable;
  const firstPointType = editable?.pointTypes.find((item) => item.status === "active");
  const firstActionCategory = editable?.categories.find(
    (item) => item.panelType === "actions" && item.status === "active",
  );
  const firstTicketCategory = editable?.categories.find(
    (item) => item.panelType === "tickets" && item.status === "active",
  );
  const actionCategories = editable?.categories.filter(
    (item) => item.panelType === "actions" && item.status === "active",
  ) ?? [];
  const ticketCategories = editable?.categories.filter(
    (item) => item.panelType === "tickets" && item.status === "active",
  ) ?? [];
  const activeActions = editable?.actionDefinitions.filter((item) => item.status === "active") ?? [];
  const activeTickets = editable?.ticketDefinitions.filter((item) => item.status === "active") ?? [];
  const activePointTypes = editable?.pointTypes.filter((item) => item.status === "active") ?? [];
  const activeQuests = editable?.questDefinitions.filter((item) => item.status === "active") ?? [];
  const actionSignature = [
    ...actionCategories.map((item) => `${item.id}:${item.sortOrder}`),
    ...activeActions.map((item) => `${item.id}:${item.categoryId ?? "none"}:${item.sortOrder}`),
  ].join("|");
  const ticketSignature = [
    ...ticketCategories.map((item) => `${item.id}:${item.sortOrder}`),
    ...activeTickets.map((item) => `${item.id}:${item.categoryId ?? "none"}:${item.sortOrder}`),
  ].join("|");
  const pointSignature = activePointTypes.map((item) => `${item.id}:${item.sortOrder}`).join("|");
  const questSignature = activeQuests.map((item) => `${item.id}:${item.sortOrder}`).join("|");
  const derivedActionRows = buildCatalogRows(actionCategories, activeActions, (item) => `${item.pointsAwarded} pt`);
  const derivedTicketRows = buildCatalogRows(ticketCategories, activeTickets, (item) => `${item.costPoints} pt`);
  const derivedPointItems = [...activePointTypes].sort((left, right) => left.sortOrder - right.sortOrder);
  const derivedQuestItems = [...activeQuests].sort((left, right) => left.sortOrder - right.sortOrder);
  const actionRows = actionRowsOverride ?? derivedActionRows;
  const ticketRows = ticketRowsOverride ?? derivedTicketRows;
  const pointItems = pointItemsOverride ?? derivedPointItems;
  const questItems = questItemsOverride ?? derivedQuestItems;

  useEffect(() => {
    setHasPendingChanges(hasPendingChanges);
    return () => setHasPendingChanges(false);
  }, [hasPendingChanges, setHasPendingChanges]);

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

  function normalizeOptionalText(value: string) {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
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
      setEditCategoryId(target.categoryId ?? "none");
      setEditValueText(String(target.pointsAwarded));
      setEditTagsText(target.tags.join(", "));
      setEditRateLimitText(JSON.stringify(target.rateLimitPolicy, null, 2));
      setEditDashboardVisibility(target.dashboardVisibility);
      return;
    }

    if (target.kind === "ticket") {
      setEditPointTypeId(target.pointTypeId);
      setEditCategoryId(target.categoryId ?? "none");
      setEditValueText(String(target.costPoints));
      setEditRateLimitText(JSON.stringify(target.rateLimitPolicy, null, 2));
      return;
    }

    setEditScopeType(target.scopeType);
    setEditTemplateType(target.templateType);
    setEditTemplateParamsText(JSON.stringify(target.templateParams, null, 2));
    setEditScale(target.scale);
    setEditSourceType(target.sourceType);
    setEditPreferredTheme(target.preferredTheme ?? "");
  }

  async function handleCreateSubmit() {
    const trimmedName = createName.trim();
    if (!createOption || !trimmedName) {
      return;
    }

    setCreatePending(true);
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
        await upsertPointType({ familyId, name: trimmedName, icon: "star" });
      } else if (createOption === "quest") {
        const firstAction = editable!.actionDefinitions.find((item) => item.status === "active");
        if (!firstAction) {
          throw new Error("Create an action first.");
        }
        await upsertQuest({
          familyId,
          name: trimmedName,
          scopeType: "child",
          templateType: "action_count",
          templateParamsJson: JSON.stringify({
            actionDefinitionId: firstAction.id,
            pointTypeId: null,
            targetCount: Number(questTarget),
            startAt: null,
            endAt: null,
            retroactive: false,
          }),
          scale: "small",
          sourceType: "parent_created",
          preferredTheme: "home",
        });
      } else if (createOption === "action") {
        if (!firstPointType) {
          throw new Error("Create a point type first.");
        }
        await upsertAction({
          familyId,
          name: trimmedName,
          pointTypeId: firstPointType.id,
          pointsAwarded: 10,
          categoryId: firstActionCategory?.id,
          tags: [],
          rateLimitPolicyJson: JSON.stringify({ type: "none" }),
          dashboardVisibility: "default",
          sortOrder: editable!.actionDefinitions.length,
        });
      } else if (createOption === "ticket") {
        if (!firstPointType) {
          throw new Error("Create a point type first.");
        }
        await upsertTicket({
          familyId,
          name: trimmedName,
          pointTypeId: firstPointType.id,
          costPoints: 50,
          categoryId: firstTicketCategory?.id,
          rateLimitPolicyJson: JSON.stringify({ type: "once_per_day" }),
          sortOrder: editable!.ticketDefinitions.length,
        });
      }

      setCreateName("");
      setCreateOption(null);
      setShowCreateChooser(false);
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
        const pointsAwarded = Number(editValueText);
        if (!Number.isFinite(pointsAwarded)) {
          throw new Error("Points must be a number.");
        }
        JSON.parse(editRateLimitText);
        await upsertAction({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          pointTypeId: editPointTypeId,
          pointsAwarded,
          categoryId: editCategoryId === "none" ? undefined : editCategoryId,
          tags: editTagsText
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
          rateLimitPolicyJson: editRateLimitText,
          dashboardVisibility: editDashboardVisibility.trim() || "default",
          sortOrder: editTarget.sortOrder,
        });
      } else if (editTarget.kind === "ticket") {
        const costPoints = Number(editValueText);
        if (!Number.isFinite(costPoints)) {
          throw new Error("Cost must be a number.");
        }
        JSON.parse(editRateLimitText);
        await upsertTicket({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          pointTypeId: editPointTypeId,
          costPoints,
          categoryId: editCategoryId === "none" ? undefined : editCategoryId,
          rateLimitPolicyJson: editRateLimitText,
          sortOrder: editTarget.sortOrder,
        });
      } else if (editTarget.kind === "quest") {
        JSON.parse(editTemplateParamsText);
        await upsertQuest({
          familyId,
          id: editTarget.id,
          name: trimmedName,
          scopeType: editScopeType,
          templateType: editTemplateType.trim() || editTarget.templateType,
          templateParamsJson: editTemplateParamsText,
          scale: editScale,
          sourceType: editSourceType,
          preferredTheme: normalizeOptionalText(editPreferredTheme),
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

  async function handleEditArchive() {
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
          : editTarget.kind === "point"
            ? "pointTypes"
            : "questDefinitions";

    await archiveEntity({ familyId, entityType, id: editTarget.id });
    setEditTarget(null);
    setEditName("");
    setEditError(null);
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
    const nextItems = moveArrayItem(questItems, fromIndex, toIndex).map((item, index) => ({
      ...item,
      sortOrder: index,
    }));
    setQuestItemsOverride(nextItems);
    await reorderConfigEntities({
      familyId,
      entityType: "questDefinitions",
      entries: nextItems.map((item) => ({
        id: item.id,
        sortOrder: item.sortOrder,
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
          onCategoryPress={(category) =>
            openEditModal({
              kind: "category",
              id: category.id,
              name: category.name,
              panelType: category.panelType,
              parentCategoryId: category.parentCategoryId,
              sortOrder: category.sortOrder,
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
              tags: item.tags,
              rateLimitPolicy: item.rateLimitPolicy,
              dashboardVisibility: item.dashboardVisibility,
              sortOrder: item.sortOrder,
            })
          }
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
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          getKey={(item) => item.id}
          getTitle={(item) => item.name}
          onSelect={(item) =>
            openEditModal({
              kind: "point",
              id: item.id,
              name: item.name,
              icon: item.icon,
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
          onCategoryPress={(category) =>
            openEditModal({
              kind: "category",
              id: category.id,
              name: category.name,
              panelType: category.panelType,
              parentCategoryId: category.parentCategoryId,
              sortOrder: category.sortOrder,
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
            })
          }
          onReordered={handleTicketReorder}
        />
      ),
    },
    {
      key: "quests",
      label: "Quests",
      icon: "?",
      content: (
        <ReorderableConfigGroup
          title="Quests"
          items={questItems}
          minHeight={configViewportHeight}
          bottomInset={configFabBottomOffset + 88}
          getKey={(item) => item.id}
          getTitle={(item) => item.name}
          onSelect={(item) =>
            openEditModal({
              kind: "quest",
              id: item.id,
              name: item.name,
              scopeType: item.scopeType,
              templateType: item.templateType,
              templateParams: item.templateParams,
              scale: item.scale,
              sourceType: item.sourceType,
              preferredTheme: item.preferredTheme,
              sortOrder: item.sortOrder,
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
            <AppButton
              label="Save AI profile"
              onPress={() =>
                saveAiProfile({
                  familyId,
                  tonePrefs: aiTone.split(",").map((item) => item.trim()).filter(Boolean),
                  communicationPrefs: ["short"],
                  childContext: [],
                  specialDaysJson: "[]",
                  safetyStatus: "approved",
                })
              }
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
            <SectionHeading title="World profile" caption="Theme cues used by the shared world." />
            <LabeledInput value={worldPrefs} onChangeText={setWorldPrefs} placeholder="World preferences" multiline />
            <AppButton
              label="Save world profile"
              tone="secondary"
              onPress={() =>
                saveWorldProfile({
                  familyId,
                  themedPreferencesJson: JSON.stringify([{ theme: "garden", value: worldPrefs }]),
                  textInputsJson: JSON.stringify([{ key: "board_title", value: "Today's Stars" }]),
                  imageAssetRefsJson: "[]",
                })
              }
            />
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
        pagerStyle={styles.configPager}
        tabBarContainerStyle={styles.configTabsContainer}
        tabBarContentStyle={styles.configTabsRow}
        tabStyle={styles.configTab}
        activeTabStyle={styles.configTabActive}
        tabLabelStyle={styles.configTabLabel}
        activeTabLabelStyle={styles.configTabLabelActive}
        pageInnerStyle={styles.configPageInner}
      />
      {showConfigureFab ? (
        <>
          <Pressable
            onPress={() => {
              if (activeTab === "points") {
                setCreateName("");
                setCreateOption("point");
                setShowCreateChooser(false);
                return;
              }
              if (activeTab === "quests") {
                setCreateName("");
                setCreateOption("quest");
                setShowCreateChooser(false);
                return;
              }
              setShowCreateChooser((current) => !current);
            }}
            style={[styles.configFab, { bottom: configFabBottomOffset }]}
          >
            <Text style={styles.configFabLabel}>+</Text>
          </Pressable>

          {showCreateChooser ? (
            <View style={[styles.configFabMenu, { bottom: configFabBottomOffset + 70 }]}>
              {createChoices.map((choice) => (
                <Pressable
                  key={choice.key}
                  onPress={() => {
                    setCreateOption(choice.key);
                    setShowCreateChooser(false);
                    setCreateName("");
                  }}
                  style={styles.configFabMenuItem}
                >
                  <Text style={styles.configFabMenuLabel}>{choice.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <Modal visible={createOption !== null} transparent animationType="fade" onRequestClose={() => setCreateOption(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.createModalCard}>
            <Text style={styles.createModalTitle}>{createTitle}</Text>
            <LabeledInput value={createName} onChangeText={setCreateName} placeholder="Name" />
            <View style={styles.createModalActions}>
              <Pressable onPress={() => setCreateOption(null)} style={styles.createModalSecondaryButton}>
                <Text style={styles.createModalSecondaryLabel}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCreateSubmit()}
                disabled={!createName.trim() || createPending}
                style={[
                  styles.createModalPrimaryButton,
                  !createName.trim() || createPending ? styles.createModalPrimaryButtonDisabled : null,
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
              <View style={styles.editFieldStack}>
                <Text style={styles.editFieldLabel}>Name</Text>
                <LabeledInput value={editName} onChangeText={setEditName} placeholder="Name" />
              </View>

              {editTarget?.kind === "point" ? (
                <View style={styles.editFieldStack}>
                  <Text style={styles.editFieldLabel}>Icon</Text>
                  <LabeledInput value={editIcon} onChangeText={setEditIcon} placeholder="Icon" />
                </View>
              ) : null}

              {editTarget?.kind === "action" || editTarget?.kind === "ticket" ? (
                <>
                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Point type</Text>
                    <SelectionRow
                      value={editPointTypeId}
                      options={editable.pointTypes.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                      onChange={setEditPointTypeId}
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>
                      {editTarget.kind === "action" ? "Points awarded" : "Cost"}
                    </Text>
                    <LabeledInput
                      value={editValueText}
                      onChangeText={setEditValueText}
                      placeholder={editTarget.kind === "action" ? "Points awarded" : "Cost"}
                      keyboardType="number-pad"
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Category</Text>
                    <SelectionRow
                      value={editCategoryId}
                      options={[
                        { value: "none", label: "None" },
                        ...(editTarget.kind === "action" ? actionCategories : ticketCategories).map((item) => ({
                          value: item.id,
                          label: item.name,
                        })),
                      ]}
                      onChange={setEditCategoryId}
                    />
                  </View>
                </>
              ) : null}

              {editTarget?.kind === "action" ? (
                <>
                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Tags</Text>
                    <LabeledInput
                      value={editTagsText}
                      onChangeText={setEditTagsText}
                      placeholder="Comma separated tags"
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Dashboard visibility</Text>
                    <LabeledInput
                      value={editDashboardVisibility}
                      onChangeText={setEditDashboardVisibility}
                      placeholder="default"
                    />
                  </View>
                </>
              ) : null}

              {editTarget?.kind === "action" || editTarget?.kind === "ticket" ? (
                <View style={styles.editFieldStack}>
                  <Text style={styles.editFieldLabel}>Rate limit policy (JSON)</Text>
                  <LabeledInput
                    value={editRateLimitText}
                    onChangeText={setEditRateLimitText}
                    placeholder='{"type":"none"}'
                    multiline
                  />
                </View>
              ) : null}

              {editTarget?.kind === "quest" ? (
                <>
                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Scope</Text>
                    <SelectionRow
                      value={editScopeType}
                      options={[
                        { value: "child", label: "Child" },
                        { value: "family_shared", label: "Family" },
                      ]}
                      onChange={(value) => setEditScopeType(value as "child" | "family_shared")}
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Template type</Text>
                    <LabeledInput
                      value={editTemplateType}
                      onChangeText={setEditTemplateType}
                      placeholder="action_count"
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Template params (JSON)</Text>
                    <LabeledInput
                      value={editTemplateParamsText}
                      onChangeText={setEditTemplateParamsText}
                      placeholder="{}"
                      multiline
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Scale</Text>
                    <SelectionRow
                      value={editScale}
                      options={[
                        { value: "small", label: "Small" },
                        { value: "medium", label: "Medium" },
                        { value: "large", label: "Large" },
                      ]}
                      onChange={(value) => setEditScale(value as "small" | "medium" | "large")}
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Source</Text>
                    <SelectionRow
                      value={editSourceType}
                      options={[
                        { value: "parent_created", label: "Parent" },
                        { value: "system_generated_default", label: "System" },
                      ]}
                      onChange={(value) =>
                        setEditSourceType(value as "parent_created" | "system_generated_default")
                      }
                    />
                  </View>

                  <View style={styles.editFieldStack}>
                    <Text style={styles.editFieldLabel}>Preferred theme</Text>
                    <LabeledInput
                      value={editPreferredTheme}
                      onChangeText={setEditPreferredTheme}
                      placeholder="Optional theme"
                    />
                  </View>
                </>
              ) : null}

              {editError ? <Text style={styles.errorText}>{editError}</Text> : null}
            </ScrollView>

            <View style={styles.createModalActions}>
              {editTarget ? (
                <Pressable onPress={() => void handleEditArchive()} style={styles.editArchiveButton}>
                  <Text style={styles.editArchiveButtonLabel}>Archive</Text>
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

function KidModeShell({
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
  const requestTicketPurchase = useMutation(api.events.requestTicketPurchase);
  const submitActionRequest = useMutation(api.events.submitChildActionRequest);
  const verifyParentPin = useMutation(api.families.verifyParentPin);
  const [panel, setPanel] = useState<KidPanel>("points");
  const [activeWorldId, setActiveWorldId] = useState<string | null>(null);
  const [exitPin, setExitPin] = useState("");
  const [showUiPanel, setShowUiPanel] = useState(false);
  const [showMapPanel, setShowMapPanel] = useState(false);
  const [showExitPrompt, setShowExitPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (home?.personalWorld?.id) {
      setActiveWorldId((current) => current ?? home.personalWorld?.id ?? null);
    }
  }, [home?.personalWorld?.id]);

  if (!home) {
    return <LoadingScreen label="Loading kid mode..." />;
  }

  const activeWorld =
    [home.personalWorld, home.sharedWorld].find((world) => world?.id === activeWorldId) ?? home.personalWorld ?? home.sharedWorld;
  const activeWorldUnlockedIds =
    activeWorld?.id === home.sharedWorld?.id ? home.sharedUnlockedIds : home.unlockedIds;
  const slotValues = textMap(
    home.worldSlotValues.filter(
      (slotValue) =>
        (slotValue.ownerScopeType === "child" && slotValue.ownerScopeId === childId) ||
        (slotValue.ownerScopeType === "family_shared" && slotValue.ownerScopeId === familyId),
    ),
  );

  const closeKidPanels = () => {
    setShowUiPanel(false);
    setShowMapPanel(false);
    setShowExitPrompt(false);
    setExitPin("");
    setError(null);
  };

  return (
    <SafeAreaView style={styles.kidSafeArea} edges={["top", "bottom", "left", "right"]}>
      <StatusBar style="light" />
      <View style={styles.kidModeScreen}>
        <View style={styles.kidWorldLayer}>
          {activeWorld ? (
            <GameWorldRenderer
              manifest={activeWorld}
              unlockedIds={activeWorldUnlockedIds}
              slotValues={slotValues}
              onNavigate={(worldId) => setActiveWorldId(worldId)}
              immersive
            />
          ) : (
            <LoadingScreen label="Loading world..." />
          )}
        </View>

        <View pointerEvents="box-none" style={styles.kidUiLayer}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setShowMapPanel(true);
              setShowUiPanel(false);
              setShowExitPrompt(false);
              setExitPin("");
              setError(null);
            }}
            style={[
              styles.kidMenuButton,
              styles.kidMapButton,
              {
                left: spacing.lg,
                bottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <Text style={styles.kidMenuButtonIcon}>#</Text>
            <Text style={styles.kidMenuButtonLabel}>Map</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setShowUiPanel(true);
              setShowMapPanel(false);
            }}
            style={[
              styles.kidMenuButton,
              {
                right: spacing.lg,
                bottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <Text style={styles.kidMenuButtonIcon}>+</Text>
            <Text style={styles.kidMenuButtonLabel}>UI</Text>
          </Pressable>
        </View>

        <Modal visible={showUiPanel} transparent animationType="fade" onRequestClose={closeKidPanels}>
          <View style={styles.kidModalRoot}>
            <Pressable style={styles.kidModalBackdrop} onPress={closeKidPanels} />
            <View
              pointerEvents="box-none"
              style={[
                styles.kidModalOverlay,
                {
                  paddingTop: insets.top,
                  paddingRight: 0,
                  paddingBottom: insets.bottom,
                  paddingLeft: 0,
                },
              ]}
            >
              <View style={styles.kidFullscreenPanel}>
                <View style={styles.kidFullscreenHeader}>
                  <Pressable
                    onPress={closeKidPanels}
                    style={styles.kidSheetBackButton}
                  >
                    <Text style={styles.kidSheetBackLabel}>Close</Text>
                  </Pressable>
                  <View style={styles.kidFullscreenHeaderText}>
                    <Text style={styles.kidMenuEyebrow}>{home.child.avatarEmoji} {home.child.name}</Text>
                    <Text style={styles.kidFullscreenTitle}>Kid UI</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setShowExitPrompt((current) => !current);
                      setExitPin("");
                      setError(null);
                    }}
                    style={styles.kidExitButton}
                  >
                    <Text style={styles.kidExitButtonLabel}>Parent exit</Text>
                  </Pressable>
                </View>

                <View style={styles.kidPanelTabsWrap}>
                  <TabRow
                    value={panel}
                    values={["actions", "points", "quests", "tickets"] as const}
                    onChange={setPanel}
                  />
                </View>

                <ScrollView contentContainerStyle={styles.kidFullscreenContent}>
                  {showExitPrompt ? (
                    <Surface tone="sand">
                      <SectionHeading title="Parent exit" caption="Leave kid mode or switch children." />
                      <LabeledInput value={exitPin} onChangeText={setExitPin} placeholder="PIN" secureTextEntry />
                      {error ? <Text style={styles.errorText}>{error}</Text> : null}
                      <View style={styles.actionRow}>
                        <AppButton
                          label="Unlock"
                          onPress={() => {
                            void (async () => {
                              const ok = await verifyParentPin({ familyId, pin: exitPin });
                              if (!ok) {
                                setError("PIN did not match.");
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
                            setShowExitPrompt(false);
                            setExitPin("");
                            setError(null);
                          }}
                        />
                      </View>
                    </Surface>
                  ) : null}

                  {panel === "actions" ? (
                    <Surface tone="grass">
                      <SectionHeading title="Actions" caption="Ask for credit on real-life wins." />
                      <View style={styles.cardGrid}>
                        {home.availableActions.map((action) => (
                          <Surface key={action.id} tone={action.availability.allowed ? "paper" : "sand"}>
                            <SectionHeading title={action.name} caption={`+${action.pointsAwarded} pts`} />
                            <Text style={styles.listSubtitle}>
                              {action.availability.allowed ? "Ask for credit" : "Wait until the limit resets"}
                            </Text>
                            <AppButton
                              label={action.availability.allowed ? "Ask parent" : "Wait"}
                              tone={action.availability.allowed ? "secondary" : "ghost"}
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

                  {panel === "points" ? (
                    <Surface tone="paper">
                      <SectionHeading title="Points" caption="Balances and recent wins." />
                      <View style={styles.sectionStack}>
                        <View style={styles.badgeRow}>
                          {Object.entries(home.balances).map(([pointTypeId, value]) => (
                            <Pill key={pointTypeId} text={`${getPointTypeLabel(home, pointTypeId)}: ${value}`} />
                          ))}
                        </View>
                        <Text style={styles.listSubtitle}>Recent activity</Text>
                        <View style={styles.badgeRow}>
                          {home.recentActivity.map((entry) => (
                            <Pill key={entry.id} text={entry.title} />
                          ))}
                        </View>
                      </View>
                    </Surface>
                  ) : null}

                  {panel === "quests" ? (
                    <Surface tone="paper">
                      <SectionHeading title="Quests" caption="Current adventures in progress." />
                      <View style={styles.list}>
                        {home.activeQuests.map((quest) => (
                          <View
                            key={`${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questDefinitionId}`}
                            style={styles.listRow}
                          >
                            <View style={{ gap: 2, flex: 1 }}>
                              <Text style={styles.listTitle}>{quest.questName}</Text>
                              <Text style={styles.listSubtitle}>{quest.progressLabel}</Text>
                            </View>
                            <Pill text={quest.scale} />
                          </View>
                        ))}
                      </View>
                    </Surface>
                  ) : null}

                  {panel === "tickets" ? (
                    <Surface tone="paper">
                      <SectionHeading title="Tickets" caption="Things you can ask for with points." />
                      <View style={styles.cardGrid}>
                        {home.ticketCatalog.map((ticket) => (
                          <Surface key={ticket.id} tone={ticket.affordable ? "sand" : "paper"}>
                            <SectionHeading title={ticket.name} caption={`${ticket.costPoints} pts`} />
                            <Text style={styles.listSubtitle}>
                              {ticket.affordable ? "Can ask now" : "Not enough points yet"}
                            </Text>
                            <AppButton
                              label={ticket.affordable ? "Ask parent" : "Locked"}
                              tone={ticket.affordable ? "secondary" : "ghost"}
                              onPress={() => requestTicketPurchase({ familyId, childId, ticketDefinitionId: ticket.id })}
                            />
                          </Surface>
                        ))}
                      </View>
                    </Surface>
                  ) : null}
                </ScrollView>
              </View>
            </View>
          </View>
        </Modal>

        <Modal visible={showMapPanel} transparent animationType="fade" onRequestClose={closeKidPanels}>
          <View style={styles.kidModalRoot}>
            <Pressable style={styles.kidModalBackdrop} onPress={closeKidPanels} />
            <View
              pointerEvents="box-none"
              style={[
                styles.kidModalOverlay,
                {
                  paddingTop: insets.top,
                  paddingRight: 0,
                  paddingBottom: insets.bottom,
                  paddingLeft: 0,
                },
              ]}
            >
              <View style={styles.kidFullscreenPanel}>
                <View style={styles.kidFullscreenHeader}>
                  <Pressable onPress={closeKidPanels} style={styles.kidSheetBackButton}>
                    <Text style={styles.kidSheetBackLabel}>Close</Text>
                  </Pressable>
                  <View style={styles.kidFullscreenHeaderText}>
                    <Text style={styles.kidMenuEyebrow}>{home.child.avatarEmoji} {home.child.name}</Text>
                    <Text style={styles.kidFullscreenTitle}>Map</Text>
                  </View>
                  <View style={styles.kidHeaderSpacer} />
                </View>

                <ScrollView contentContainerStyle={styles.kidFullscreenContent}>
                  <Surface tone="sky">
                    <SectionHeading
                      title="World map"
                      caption={activeWorld ? `${activeWorld.name} is active now.` : "Choose a world."}
                    />
                    {home.worldMap && activeWorld ? (
                      <WorldMap
                        map={home.worldMap}
                        activeWorldId={activeWorld.id}
                        onSelectWorld={(worldId) => {
                          setActiveWorldId(worldId);
                          closeKidPanels();
                        }}
                      />
                    ) : (
                      <Text style={styles.listSubtitle}>No map is ready yet.</Text>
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
            <ParentScreenHeader
              title="Configure"
              action={
                hasConfigPendingChanges ? (
                  <Pressable
                    disabled={applyingConfigChanges}
                    onPress={async () => {
                      setApplyingConfigChanges(true);
                      try {
                        await publishDraft({ familyId });
                      } finally {
                        setApplyingConfigChanges(false);
                      }
                    }}
                    style={[
                      styles.configureApplyButton,
                      applyingConfigChanges ? styles.configureApplyButtonDisabled : null,
                    ]}
                  >
                    <Text style={styles.configureApplyButtonLabel}>
                      {applyingConfigChanges ? "Applying..." : "Apply changes"}
                    </Text>
                  </Pressable>
                ) : null
              }
            />
            <ConfigSection
              familyId={familyId}
              setHasPendingChanges={setHasConfigPendingChanges}
              bottomNavHeight={bottomNavHeight}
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

function ReorderableConfigGroup<T>({
  title,
  items,
  getKey,
  getTitle,
  onSelect,
  onReordered,
  bottomInset = 0,
  minHeight = 360,
}: {
  title: string;
  items: T[];
  getKey: (item: T) => string;
  getTitle: (item: T) => string;
  onSelect: (item: T) => void;
  onReordered: (fromIndex: number, toIndex: number) => Promise<void>;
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
        onReordered={onReordered}
        ListEmptyComponent={<Text style={styles.listSubtitle}>No items yet.</Text>}
        renderItem={({ item, onDragStart, onDragEnd, isActive }: DragListRenderItemInfo<T>) => (
          <Pressable
            onPress={() => onSelect(item)}
            onLongPress={onDragStart}
            onPressOut={onDragEnd}
            delayLongPress={180}
            style={[
              styles.reorderableRow,
              isActive ? styles.reorderableRowActive : null,
            ]}
          >
            <Text style={styles.listTitle}>{getTitle(item)}</Text>
            <Text style={styles.reorderHint}>Reorder</Text>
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
  onCategoryPress,
  onItemPress,
  onReordered,
  bottomInset = 0,
  minHeight = 360,
}: {
  title: string;
  rows: Array<CatalogListRow<TItem>>;
  emptyLabel: string;
  onCategoryPress: (category: CatalogCategory) => void;
  onItemPress: (item: TItem) => void;
  onReordered: (fromIndex: number, toIndex: number) => Promise<void>;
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
        onReordered={onReordered}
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
              onPressOut={onDragEnd}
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
                <Text style={styles.reorderHint}>Reorder</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function SelectionRow({
  value,
  options,
  onChange,
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.selectionRow}>
      {options.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          active={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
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
  kidSafeArea: {
    flex: 1,
    backgroundColor: "#18314a",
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
  kidMenuButton: {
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
    ...shadows.card,
  },
  kidMapButton: {
    backgroundColor: "#b7ebff",
  },
  kidMenuButtonIcon: {
    color: "#18314a",
    fontSize: 28,
    lineHeight: 28,
    fontWeight: "800",
  },
  kidMenuButtonLabel: {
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
  kidMenuEyebrow: {
    color: "#7a6948",
    fontSize: typography.small.fontSize,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  kidMenuTitle: {
    color: "#18314a",
    fontSize: 28,
    fontWeight: "800",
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
  kidFullscreenHeaderText: {
    flex: 1,
    gap: 2,
  },
  kidFullscreenTitle: {
    color: "#18314a",
    fontSize: 28,
    fontWeight: "800",
  },
  kidPanelTabsWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  kidSheetHeader: {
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
  kidSheetBackButton: {
    borderRadius: radii.pill,
    backgroundColor: "#f2e6cf",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  kidSheetBackLabel: {
    color: "#18314a",
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  kidSheetCloseButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  kidSheetCloseLabel: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  kidSheetContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  kidFullscreenContent: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  kidStatsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  kidExitButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.ink,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  kidExitButtonLabel: {
    color: colors.paperStrong,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  kidHeaderSpacer: {
    width: 92,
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
  reorderHint: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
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
  selectionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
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
  configFab: {
    position: "absolute",
    right: spacing.lg,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.sun,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 12,
    ...shadows.card,
  },
  configFabLabel: {
    color: colors.ink,
    fontSize: 34,
    lineHeight: 34,
    fontWeight: "700",
  },
  configFabMenu: {
    position: "absolute",
    right: spacing.lg,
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
  editArchiveButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.danger,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  editArchiveButtonLabel: {
    color: colors.danger,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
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

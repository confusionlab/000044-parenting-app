import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  colors,
  radii,
  shadows,
  spacing,
  typography,
} from "@repo/design-tokens";
import {
  AppButton,
  PaperBackdrop,
  PaperTabButton,
  PaperTextureProvider,
  Pill,
  SectionHeading,
  Surface,
} from "@repo/ui-native";

import {
  growKidsMenuBridge,
  growKidsMenuEvents,
  type ChildBootstrap,
  type ChildMenuRequestResultPayload,
  type ChildMenuStatePayload,
} from "./GrowKidsMenuBridge";
import { KidTicketCard } from "./KidTicketCard";

type PanelKey = "actions" | "points" | "quests" | "tickets";
type RequestDraft =
  | { kind: "action"; id: string; title: string }
  | { kind: "ticket"; id: string; title: string }
  | null;

type MenuProps = {
  bootstrap?: ChildBootstrap | null;
  runtimeErrorMessage?: string | null;
};

const panelOrder: PanelKey[] = ["actions", "points", "quests", "tickets"];
const paperTextureSource = require("./assets/paper.png");

export function GrowKidsMenuApp({
  bootstrap: initialBootstrap = null,
  runtimeErrorMessage: initialRuntimeErrorMessage = null,
}: MenuProps) {
  const [bootstrap, setBootstrap] = useState<ChildBootstrap | null>(
    initialBootstrap,
  );
  const [runtimeErrorMessage, setRuntimeErrorMessage] = useState<string | null>(
    initialRuntimeErrorMessage,
  );
  const [activePanel, setActivePanel] = useState<PanelKey>("actions");
  const [pendingRequest, setPendingRequest] = useState<RequestDraft>(null);
  const [pendingNoteText, setPendingNoteText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);

  useEffect(() => {
    const stateSubscription = growKidsMenuEvents.addListener(
      "menuStateChanged",
      (payload: ChildMenuStatePayload) => {
        setBootstrap(payload.bootstrap ?? null);
        setRuntimeErrorMessage(payload.runtimeErrorMessage ?? null);
      },
    );
    const requestSubscription = growKidsMenuEvents.addListener(
      "menuRequestResult",
      (payload: ChildMenuRequestResultPayload) => {
        setIsSubmitting(false);
        if (payload.success) {
          setPendingRequest(null);
          setPendingNoteText("");
          setRequestFeedback(
            payload.requestKind === "action"
              ? "Request sent."
              : "Ticket requested.",
          );
          growKidsMenuBridge.refreshSnapshot();
          return;
        }

        setRequestFeedback(payload.message ?? "Something went wrong.");
      },
    );

    return () => {
      stateSubscription.remove();
      requestSubscription.remove();
    };
  }, []);

  const pointTypeNameById = useMemo(() => {
    const entries = bootstrap?.snapshot.pointTypes ?? [];
    return new Map(
      entries.map((pointType) => [pointType.id, pointType.name] as const),
    );
  }, [bootstrap]);

  const childSnapshot = bootstrap?.snapshot ?? null;
  const child = childSnapshot?.child ?? null;
  const todayPoints = childSnapshot?.todayPointsSummary ?? null;

  function submitPendingRequest() {
    if (!pendingRequest || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setRequestFeedback(null);
    if (pendingRequest.kind === "action") {
      growKidsMenuBridge.requestActionCredit(
        pendingRequest.id,
        pendingNoteText.trim().length > 0 ? pendingNoteText.trim() : null,
      );
      return;
    }

    growKidsMenuBridge.requestTicket(pendingRequest.id);
  }

  function openRequestDraft(nextDraft: RequestDraft) {
    setPendingRequest(nextDraft);
    setPendingNoteText("");
    setRequestFeedback(null);
  }

  return (
    <PaperTextureProvider textureSource={paperTextureSource}>
      <SafeAreaView style={styles.appShell}>
        <PaperBackdrop opacity={0.22}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>
                {child ? `${child.avatarEmoji} ${child.name}` : "Child menu"}
              </Text>
              <Text style={styles.title}>Menu</Text>
              <Text style={styles.subtitle}>
                Requests and progress live here. The world stays in Unity.
              </Text>
            </View>
            <AppButton
              label="Back"
              onPress={() => growKidsMenuBridge.closeMenu()}
              tone="ghost"
            />
          </View>

          {runtimeErrorMessage ? (
            <Surface tone="sand">
              <Text style={styles.errorLabel}>{runtimeErrorMessage}</Text>
            </Surface>
          ) : null}

          <View style={styles.tabRow}>
            {panelOrder.map((panel) => {
              const active = panel === activePanel;
              return (
                <PaperTabButton
                  key={panel}
                  active={active}
                  onPress={() => setActivePanel(panel)}
                  stretch
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      active ? styles.tabLabelActive : null,
                    ]}
                  >
                    {panel[0]!.toUpperCase() + panel.slice(1)}
                  </Text>
                </PaperTabButton>
              );
            })}
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            {!childSnapshot ? (
              <Surface tone="paper">
                <Text style={styles.emptyLabel}>
                  Loading the latest child snapshot...
                </Text>
              </Surface>
            ) : null}

            {childSnapshot && activePanel === "actions" ? (
              <View style={styles.sectionStack}>
                <Surface tone="paper">
                  <SectionHeading
                    title="Ready actions"
                    caption="These are standard app-style requests now, not Unity overlays."
                  />
                  <View style={styles.cardList}>
                    {childSnapshot.availableActions.length > 0 ? (
                      childSnapshot.availableActions.map((action) => {
                        const pointTypeName =
                          pointTypeNameById.get(action.pointTypeId) ?? "points";
                        return (
                          <Surface key={action.id} tone="sky">
                            <View style={styles.cardHeader}>
                              <Text style={styles.cardTitle}>
                                {action.name}
                              </Text>
                              <Pill
                                text={`+${action.pointsAwarded} ${pointTypeName}`}
                              />
                            </View>
                            <Text style={styles.cardMeta}>
                              {action.availability.allowed
                                ? "Ready now"
                                : action.availability.nextAvailableAt
                                  ? `Next: ${formatDate(action.availability.nextAvailableAt)}`
                                  : "Not available yet"}
                            </Text>
                            <AppButton
                              label={
                                action.availability.allowed
                                  ? "Request"
                                  : "Unavailable"
                              }
                              onPress={() =>
                                action.availability.allowed
                                  ? openRequestDraft({
                                      kind: "action",
                                      id: action.id,
                                      title: action.name,
                                    })
                                  : undefined
                              }
                              tone={
                                action.availability.allowed
                                  ? "primary"
                                  : "ghost"
                              }
                            />
                          </Surface>
                        );
                      })
                    ) : (
                      <Text style={styles.emptyLabel}>
                        No actions are ready yet.
                      </Text>
                    )}
                  </View>
                </Surface>
              </View>
            ) : null}

            {childSnapshot && activePanel === "points" ? (
              <View style={styles.sectionStack}>
                <Surface tone="paper">
                  <SectionHeading
                    title="Today"
                    caption={
                      todayPoints
                        ? `${todayPoints.total} total points today.`
                        : "No points yet."
                    }
                  />
                  <View style={styles.cardList}>
                    {todayPoints?.byPointType.length ? (
                      todayPoints.byPointType.map((summary) => (
                        <Surface key={summary.pointTypeId} tone="grass">
                          <View style={styles.cardHeader}>
                            <Text style={styles.cardTitle}>
                              {summary.pointTypeName}
                            </Text>
                            <Pill text={`${summary.amount}`} />
                          </View>
                        </Surface>
                      ))
                    ) : (
                      <Text style={styles.emptyLabel}>
                        Nothing earned yet today.
                      </Text>
                    )}
                  </View>
                </Surface>

                <Surface tone="paper">
                  <SectionHeading
                    title="Balances"
                    caption="Current available balance by point type."
                  />
                  <View style={styles.cardList}>
                    {childSnapshot.pointTypes.map((pointType) => (
                      <Surface key={pointType.id} tone="sand">
                        <View style={styles.cardHeader}>
                          <Text style={styles.cardTitle}>{pointType.name}</Text>
                          <Pill
                            text={`${childSnapshot.balances[pointType.id] ?? 0}`}
                          />
                        </View>
                      </Surface>
                    ))}
                  </View>
                </Surface>
              </View>
            ) : null}

            {childSnapshot && activePanel === "quests" ? (
              <View style={styles.sectionStack}>
                <QuestSection
                  title="Active"
                  tone="sky"
                  items={childSnapshot.activeQuests.map((quest) => ({
                    id: quest.questId,
                    name: quest.questName,
                    detail: quest.progressLabel,
                    trailing: quest.unlockName ?? "Reward pending",
                  }))}
                  emptyLabel="No active quests right now."
                />
                <QuestSection
                  title="Planned"
                  tone="sand"
                  items={childSnapshot.plannedQuests.map((quest) => ({
                    id: quest.questId,
                    name: quest.questName,
                    detail: `Queue #${quest.queuePosition + 1}  ${quest.progressLabel}`,
                    trailing: quest.unlockName ?? "Reward pending",
                  }))}
                  emptyLabel="No queued quests."
                />
                <QuestSection
                  title="Done"
                  tone="grass"
                  items={childSnapshot.completedQuests.map((quest) => ({
                    id: quest.questId,
                    name: quest.questName,
                    detail: quest.progressLabel,
                    trailing: quest.unlockName ?? "Reward earned",
                  }))}
                  emptyLabel="Nothing completed yet."
                />
              </View>
            ) : null}

            {childSnapshot && activePanel === "tickets" ? (
              <View style={styles.sectionStack}>
                <Surface tone="paper">
                  <SectionHeading
                    title="Tickets"
                    caption="The shell handles the real request, then the menu refreshes."
                  />
                  <View style={styles.cardList}>
                    {childSnapshot.ticketCatalog.length > 0 ? (
                      childSnapshot.ticketCatalog.map((ticket) => {
                        const pointTypeName =
                          pointTypeNameById.get(ticket.pointTypeId) ?? "points";
                        const canRequest =
                          ticket.affordable && ticket.availability.allowed;
                        const pointsNeeded = Math.max(
                          ticket.costPoints -
                            (childSnapshot.balances[ticket.pointTypeId] ?? 0),
                          0,
                        );
                        const statusLabel = canRequest
                          ? "Ready now"
                          : !ticket.affordable
                            ? `Need ${pointsNeeded} more ${pointTypeName}`
                            : ticket.availability.nextAvailableAt
                              ? `Next: ${formatDate(ticket.availability.nextAvailableAt)}`
                              : "Not available yet";
                        return (
                          <KidTicketCard
                            key={ticket.id}
                            id={ticket.id}
                            name={ticket.name}
                            costLabel={`${ticket.costPoints} ${pointTypeName}`}
                            statusLabel={statusLabel}
                            canRequest={canRequest}
                            colorIndex={ticket.sortOrder}
                            onPress={() =>
                              canRequest
                                ? openRequestDraft({
                                    kind: "ticket",
                                    id: ticket.id,
                                    title: ticket.name,
                                  })
                                : undefined
                            }
                          />
                        );
                      })
                    ) : (
                      <Text style={styles.emptyLabel}>
                        No tickets are set up yet.
                      </Text>
                    )}
                  </View>
                </Surface>
              </View>
            ) : null}
          </ScrollView>

          <Modal
            animationType="fade"
            transparent
            visible={pendingRequest !== null}
            onRequestClose={() => {
              if (!isSubmitting) {
                setPendingRequest(null);
              }
            }}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>
                  {pendingRequest?.kind === "action"
                    ? "Request action?"
                    : "Request ticket?"}
                </Text>
                <Text style={styles.modalBody}>
                  {pendingRequest?.title ?? ""}
                </Text>
                {pendingRequest?.kind === "action" ? (
                  <TextInput
                    placeholder="Optional note"
                    placeholderTextColor={colors.inkSoft}
                    value={pendingNoteText}
                    onChangeText={setPendingNoteText}
                    style={styles.noteInput}
                  />
                ) : null}
                {requestFeedback ? (
                  <Text style={styles.requestFeedback}>{requestFeedback}</Text>
                ) : null}
                <View style={styles.modalActions}>
                  <AppButton
                    label="Cancel"
                    onPress={() => {
                      if (!isSubmitting) {
                        setPendingRequest(null);
                      }
                    }}
                    tone="ghost"
                  />
                  <AppButton
                    label={isSubmitting ? "Sending..." : "Confirm"}
                    onPress={submitPendingRequest}
                    tone="primary"
                  />
                </View>
              </View>
            </View>
          </Modal>
        </PaperBackdrop>
      </SafeAreaView>
    </PaperTextureProvider>
  );
}

function QuestSection({
  title,
  tone,
  items,
  emptyLabel,
}: {
  title: string;
  tone: "sky" | "sand" | "grass";
  items: Array<{ id: string; name: string; detail: string; trailing: string }>;
  emptyLabel: string;
}) {
  return (
    <Surface tone="paper">
      <SectionHeading title={title} />
      <View style={styles.cardList}>
        {items.length > 0 ? (
          items.map((item) => (
            <Surface key={item.id} tone={tone}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardMeta}>{item.detail}</Text>
              <Text style={styles.questReward}>Reward: {item.trailing}</Text>
            </Surface>
          ))
        ) : (
          <Text style={styles.emptyLabel}>{emptyLabel}</Text>
        )}
      </View>
    </Surface>
  );
}

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  title: {
    color: colors.ink,
    fontSize: 36,
    fontWeight: "800",
  },
  subtitle: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
    lineHeight: 20,
  },
  errorLabel: {
    color: colors.danger,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  tabRow: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    flexDirection: "row",
    gap: spacing.sm,
  },
  tabLabel: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "800",
  },
  tabLabelActive: {
    color: colors.paperStrong,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  sectionStack: {
    gap: spacing.lg,
  },
  cardList: {
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: typography.heading.fontSize,
    fontWeight: "800",
    flex: 1,
  },
  cardMeta: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
    lineHeight: 20,
  },
  questReward: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  emptyLabel: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(17, 24, 39, 0.28)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  modalCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.paper,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "800",
  },
  modalBody: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
  },
  noteInput: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.ink,
    backgroundColor: colors.paperStrong,
  },
  requestFeedback: {
    color: colors.danger,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
});

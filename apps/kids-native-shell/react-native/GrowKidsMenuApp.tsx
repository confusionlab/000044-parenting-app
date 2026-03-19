import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SvgXml } from "react-native-svg";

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

const panelOrder: PanelKey[] = ["actions", "points", "tickets", "quests"];
const paperTextureSource = require("./assets/paper.png");
const avocadoIllustrationSource = require("./assets/figma/avocado.png");
const figmaCheckIconXml = `<svg preserveAspectRatio="none" viewBox="0 0 16.1678 13.3145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1.90227 6.3202C2.65617 7.46923 4.08084 9.41281 5.34785 11.4125C7.9478 7.70083 10.3987 4.71867 14.2656 1.90219" stroke="white" stroke-width="3.80411" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const panelThemes: Record<
  PanelKey,
  {
    fill: string;
    shadow: string;
    text: string;
  }
> = {
  actions: { fill: "#98A8FF", shadow: "#82612B", text: "#FFFFFF" },
  points: { fill: "#F0AF00", shadow: "#8E6923", text: "#FFFFFF" },
  tickets: { fill: "#EE9AA4", shadow: "#93604E", text: "#FFFFFF" },
  quests: { fill: "#A8D09B", shadow: "#6E5A30", text: "#FFFFFF" },
};

type MenuGridItem = {
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  canPress: boolean;
  onPress: () => void;
};

type MenuGridSection = {
  key: string;
  title: string;
  items: MenuGridItem[];
};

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
  const todayPoints = childSnapshot?.todayPointsSummary ?? null;
  const { width: windowWidth } = useWindowDimensions();
  const horizontalPadding = windowWidth >= 1024 ? 60 : spacing.lg;
  const gridGap = 24;
  const tabGap = 24;
  const sectionWidth = Math.max(0, windowWidth - horizontalPadding * 2);
  const cardWidth = Math.max(180, Math.floor((sectionWidth - gridGap * 3) / 4));
  const tabWidth = Math.max(160, Math.floor((sectionWidth - tabGap * 3) / 4));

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

  const actionSections = useMemo<MenuGridSection[]>(() => {
    if (!childSnapshot) {
      return [];
    }

    const sortedPointTypes = [...childSnapshot.pointTypes].sort(
      (left, right) => left.sortOrder - right.sortOrder,
    );
    const sections = sortedPointTypes
      .map((pointType) => {
        const items = childSnapshot.availableActions
          .filter((action) => action.pointTypeId === pointType.id)
          .sort((left, right) => left.sortOrder - right.sortOrder)
          .map((action) => ({
            id: action.id,
            title: action.name,
            subtitle: `+${action.pointsAwarded} ${pointType.name} Points`,
            actionLabel: action.availability.allowed ? "Done" : "Wait",
            canPress: action.availability.allowed,
            onPress: () =>
              openRequestDraft({
                kind: "action",
                id: action.id,
                title: action.name,
              }),
          }));

        return items.length > 0
          ? {
              key: pointType.id,
              title: pointType.name,
              items,
            }
          : null;
      })
      .filter((section): section is MenuGridSection => section !== null);

    return sections;
  }, [childSnapshot]);

  return (
    <PaperTextureProvider textureSource={paperTextureSource}>
      <View style={styles.screenRoot}>
        <PaperBackdrop opacity={0.22} style={StyleSheet.absoluteFill} />
        <SafeAreaView style={[styles.appShell, styles.appShellTransparent]}>
          <View style={styles.header}>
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

          <View
            style={[
              styles.tabRow,
              { paddingHorizontal: horizontalPadding, columnGap: tabGap },
            ]}
          >
            {panelOrder.map((panel) => {
              const active = panel === activePanel;
              return (
                <PaperTabButton
                  key={panel}
                  active={active}
                  onPress={() => setActivePanel(panel)}
                  activePalette={{
                    face: panelThemes[panel].fill,
                    edge: panelThemes[panel].shadow,
                    border: panelThemes[panel].fill,
                  }}
                  style={{ width: tabWidth }}
                  faceStyle={styles.topTabFace}
                  contentStyle={styles.topTabContent}
                >
                  <Text
                    style={[
                      styles.topTabLabel,
                      active ? styles.topTabLabelActive : styles.topTabLabelInactive,
                    ]}
                  >
                    {panel[0]!.toUpperCase() + panel.slice(1)}
                  </Text>
                </PaperTabButton>
              );
            })}
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingHorizontal: horizontalPadding },
            ]}
          >
            {!childSnapshot ? (
              <Surface tone="paper">
                <Text style={styles.emptyLabel}>
                  Loading the latest child snapshot...
                </Text>
              </Surface>
            ) : null}

            {childSnapshot && activePanel === "actions" ? (
              <View style={styles.sectionStack}>
                {actionSections.length > 0 ? (
                  actionSections.map((section) => (
                    <View key={section.key} style={styles.menuSection}>
                      <Text style={styles.menuSectionTitle}>{section.title}</Text>
                      <View style={[styles.menuGrid, { gap: gridGap }]}>
                        {section.items.map((item) => (
                          <ActionMenuCard
                            key={item.id}
                            item={item}
                            width={cardWidth}
                          />
                        ))}
                      </View>
                    </View>
                  ))
                ) : (
                  <Surface tone="paper">
                    <Text style={styles.emptyLabel}>
                      No actions are ready yet.
                    </Text>
                  </Surface>
                )}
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
        </SafeAreaView>
      </View>
    </PaperTextureProvider>
  );
}

function ActionMenuCard({
  item,
  width,
}: {
  item: MenuGridItem;
  width: number;
}) {
  return (
    <View style={[styles.actionMenuCard, { width }]}>
      <Image
        source={paperTextureSource}
        resizeMode="repeat"
        style={styles.actionMenuCardTexture}
      />
      <View style={styles.actionMenuCardTextBlock}>
        <Text numberOfLines={2} style={styles.actionMenuCardTitle}>
          {item.title}
        </Text>
        <Text style={styles.actionMenuCardSubtitle}>{item.subtitle}</Text>
      </View>

      <View style={styles.actionMenuCardArtWrap}>
        <Image
          source={avocadoIllustrationSource}
          resizeMode="contain"
          style={styles.actionMenuCardArt}
        />
      </View>
      <AppButton
        label={item.actionLabel}
        onPress={() => {
          if (item.canPress) {
            item.onPress();
          }
        }}
        tone="accent"
        size="sm"
        leading={<SvgXml xml={figmaCheckIconXml} width={16} height={13} />}
        style={[
          styles.actionMenuCardButton,
          !item.canPress ? styles.actionMenuCardButtonDisabled : null,
        ]}
        labelStyle={styles.actionMenuCardButtonLabel}
      />
    </View>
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
  screenRoot: {
    flex: 1,
    backgroundColor: "#D9CFBA",
  },
  appShell: {
    flex: 1,
    backgroundColor: "#D9CFBA",
  },
  appShellTransparent: {
    backgroundColor: "transparent",
  },
  header: {
    paddingHorizontal: 60,
    paddingTop: 20,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.md,
  },
  errorLabel: {
    color: colors.danger,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  tabRow: {
    paddingBottom: 24,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  topTabFace: {
    minHeight: 74,
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  topTabContent: {
    minHeight: 30,
  },
  topTabLabel: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
  },
  topTabLabelActive: {
    color: colors.paperStrong,
  },
  topTabLabelInactive: {
    color: colors.inkSoft,
  },
  scrollContent: {
    paddingBottom: 40,
    gap: 28,
  },
  sectionStack: {
    gap: 28,
  },
  menuSection: {
    gap: 18,
  },
  menuSectionTitle: {
    color: "#4A4330",
    fontSize: 42,
    lineHeight: 46,
    fontWeight: "800",
  },
  menuGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  actionMenuCard: {
    minHeight: 196,
    borderRadius: 28,
    backgroundColor: "#F6ECD8",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(120, 102, 63, 0.08)",
    shadowColor: "#C5B28A",
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 4, height: 6 },
    elevation: 3,
  },
  actionMenuCardTexture: {
    ...StyleSheet.absoluteFillObject,
    mixBlendMode: "overlay",
  },
  actionMenuCardTextBlock: {
    gap: 2,
  },
  actionMenuCardTitle: {
    color: "#4B4024",
    fontSize: 22,
    lineHeight: 24,
    fontWeight: "700",
  },
  actionMenuCardSubtitle: {
    color: "#655430",
    fontSize: 14,
    lineHeight: 16,
    fontWeight: "500",
  },
  actionMenuCardArtWrap: {
    height: 120,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
  },
  actionMenuCardArt: {
    width: 88,
    height: 100,
  },
  actionMenuCardButton: {
    alignSelf: "flex-end",
  },
  actionMenuCardButtonDisabled: {
    opacity: 0.48,
  },
  actionMenuCardButtonLabel: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "800",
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

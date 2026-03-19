import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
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
  AppText as Text,
  AppButton,
  PaperBackdrop,
  PaperPanel,
  PaperTextureProvider,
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
const paperTextureLightSource = require("./assets/paper-light.png");
const paperTextureDarkSource = require("./assets/paper-dark.png");
const avocadoIllustrationSource = require("./assets/figma/avocado.png");
const figmaCheckIconXml = `<svg preserveAspectRatio="none" viewBox="0 0 16.1678 13.3145" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1.90227 6.3202C2.65617 7.46923 4.08084 9.41281 5.34785 11.4125C7.9478 7.70083 10.3987 4.71867 14.2656 1.90219" stroke="white" stroke-width="3.80411" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const backArrowIconXml = `<svg preserveAspectRatio="xMidYMid meet" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14.5 5.5L8 12L14.5 18.5" stroke="#2E2518" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const panelThemes: Record<
  PanelKey,
  {
    fill: string;
    text: string;
  }
> = {
  actions: { fill: "#98A8FF", text: "#FFFFFF" },
  points: { fill: "#F0AF00", text: "#FFFFFF" },
  tickets: { fill: "#EE9AA4", text: "#FFFFFF" },
  quests: { fill: "#A8D09B", text: "#FFFFFF" },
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
          setRequestFeedback(null);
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
  const { width: windowWidth } = useWindowDimensions();
  const horizontalPadding = windowWidth >= 1024 ? 60 : spacing.lg;
  const gridGap = 24;
  const tabGap = 24;
  const sectionWidth = Math.max(0, windowWidth - horizontalPadding * 2);
  const cardWidth = Math.max(180, Math.floor((sectionWidth - gridGap * 3) / 4));
  const modalTitle =
    pendingRequest?.kind === "action"
      ? `Have you done ${pendingRequest.title}?`
      : pendingRequest?.kind === "ticket"
        ? "Request ticket?"
        : "";
  const modalBody =
    pendingRequest?.kind === "ticket" ? pendingRequest.title : null;

  function submitPendingRequest() {
    if (!pendingRequest || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setRequestFeedback(null);
    if (pendingRequest.kind === "action") {
      growKidsMenuBridge.requestActionCredit(pendingRequest.id, null);
      return;
    }

    growKidsMenuBridge.requestTicket(pendingRequest.id);
  }

  function openRequestDraft(nextDraft: RequestDraft) {
    setPendingRequest(nextDraft);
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
    <PaperTextureProvider
      lightTextureSource={paperTextureLightSource}
      darkTextureSource={paperTextureDarkSource}
    >
      <View style={styles.screenRoot}>
        <PaperBackdrop opacity={0.22} style={StyleSheet.absoluteFill} />
        <SafeAreaView style={[styles.appShell, styles.appShellTransparent]}>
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
            <AppButton
              accessibilityLabel="Back"
              onPress={() => growKidsMenuBridge.closeMenu()}
              tone="ghost"
              size="lg"
              shape="circle"
              leading={<SvgXml xml={backArrowIconXml} width={28} height={28} />}
              style={styles.backSectionButton}
            />
            {panelOrder.map((panel) => {
              const active = panel === activePanel;
              return (
                <AppButton
                  key={panel}
                  label={panel[0]!.toUpperCase() + panel.slice(1)}
                  onPress={() => setActivePanel(panel)}
                  tone="ghost"
                  size="lg"
                  fill
                  faceColor={active ? panelThemes[panel].fill : colors.sandLight}
                  textColor={active ? panelThemes[panel].text : colors.inkSoft}
                  style={styles.sectionTabButton}
                />
              );
            })}
          </View>

          {!childSnapshot ? (
            <ScrollView
              contentContainerStyle={[
                styles.scrollContent,
                { paddingHorizontal: horizontalPadding },
              ]}
            >
              <Surface tone="paper">
                <Text style={styles.emptyLabel}>
                  Loading the latest child snapshot...
                </Text>
              </Surface>
            </ScrollView>
          ) : (
            <View style={styles.contentViewport}>
              <View
                pointerEvents={activePanel === "actions" ? "auto" : "none"}
                style={[
                  styles.panelPane,
                  activePanel === "actions"
                    ? styles.panelPaneVisible
                    : styles.panelPaneHidden,
                ]}
              >
                <ScrollView
                  style={styles.panelScroll}
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingHorizontal: horizontalPadding },
                  ]}
                >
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
                </ScrollView>
              </View>

              <View
                pointerEvents={activePanel === "points" ? "auto" : "none"}
                style={[
                  styles.panelPane,
                  activePanel === "points"
                    ? styles.panelPaneVisible
                    : styles.panelPaneHidden,
                ]}
              >
                <ScrollView
                  style={styles.panelScroll}
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingHorizontal: horizontalPadding },
                  ]}
                >
                  <View style={styles.sectionStack}>
                    <Surface tone="paper">
                      {childSnapshot.pointTypes.length > 0 ? (
                        <View style={styles.pointsBalanceBoard}>
                          <View style={styles.pointsBalanceGrid}>
                            {childSnapshot.pointTypes.map((pointType) => (
                              <View
                                key={pointType.id}
                                style={styles.pointsBalanceColumn}
                              >
                                <Text style={styles.pointsBalanceName}>
                                  {pointType.name}
                                </Text>
                                <Text style={styles.pointsBalanceValue}>
                                  {childSnapshot.balances[pointType.id] ?? 0}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      ) : (
                        <View style={styles.pointsBalanceBoard}>
                          <Text style={styles.emptyLabel}>No point types yet.</Text>
                        </View>
                      )}
                    </Surface>
                  </View>
                </ScrollView>
              </View>

              <View
                pointerEvents={activePanel === "quests" ? "auto" : "none"}
                style={[
                  styles.panelPane,
                  activePanel === "quests"
                    ? styles.panelPaneVisible
                    : styles.panelPaneHidden,
                ]}
              >
                <ScrollView
                  style={styles.panelScroll}
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingHorizontal: horizontalPadding },
                  ]}
                >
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
                </ScrollView>
              </View>

              <View
                pointerEvents={activePanel === "tickets" ? "auto" : "none"}
                style={[
                  styles.panelPane,
                  activePanel === "tickets"
                    ? styles.panelPaneVisible
                    : styles.panelPaneHidden,
                ]}
              >
                <ScrollView
                  style={styles.panelScroll}
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingHorizontal: horizontalPadding },
                  ]}
                >
                  <View style={styles.sectionStack}>
                    {childSnapshot.ticketCatalog.length > 0 ? (
                      <View style={styles.ticketGrid}>
                        {childSnapshot.ticketCatalog.map((ticket) => {
                          const pointTypeName =
                            pointTypeNameById.get(ticket.pointTypeId) ?? "points";
                          const currentPoints =
                            childSnapshot.balances[ticket.pointTypeId] ?? 0;
                          const canRequest =
                            ticket.affordable && ticket.availability.allowed;
                          const availabilityLabel = !ticket.availability.allowed
                            ? ticket.availability.nextAvailableAt
                              ? `Next: ${formatDate(ticket.availability.nextAvailableAt)}`
                              : "Not available yet"
                            : null;
                          return (
                            <KidTicketCard
                              key={ticket.id}
                              id={ticket.id}
                              name={ticket.name}
                              pointTypeName={pointTypeName}
                              costPoints={ticket.costPoints}
                              currentPoints={currentPoints}
                              availabilityLabel={availabilityLabel}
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
                        })}
                      </View>
                    ) : (
                      <Text style={styles.emptyLabel}>No tickets are set up yet.</Text>
                    )}
                  </View>
                </ScrollView>
              </View>
            </View>
          )}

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
              <PaperPanel style={styles.modalCard}>
                <View style={styles.modalContent}>
                  <Text style={styles.modalTitle}>{modalTitle}</Text>
                  {modalBody ? (
                    <Text style={styles.modalBody}>{modalBody}</Text>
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
                      size="md"
                    />
                    <AppButton
                      label={isSubmitting ? "Sending..." : "Confirm"}
                      onPress={submitPendingRequest}
                      tone="primary"
                      size="md"
                    />
                    </View>
                  </View>
              </PaperPanel>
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
    <PaperPanel
      radius={28}
      style={[styles.actionMenuCard, { width }]}
    >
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
        onPress={item.onPress}
        tone="accent"
        size="sm"
        disabled={!item.canPress}
        leading={<SvgXml xml={figmaCheckIconXml} width={16} height={13} />}
        style={styles.actionMenuCardButton}
      />
    </PaperPanel>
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
  errorLabel: {
    color: colors.danger,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  tabRow: {
    paddingTop: 20,
    paddingBottom: 24,
    flexDirection: "row",
    alignItems: "stretch",
  },
  backSectionButton: {
    alignSelf: "center",
  },
  sectionTabButton: {
    flex: 1,
  },
  contentViewport: {
    flex: 1,
    position: "relative",
  },
  panelPane: {
    ...StyleSheet.absoluteFillObject,
  },
  panelPaneVisible: {
    opacity: 1,
    zIndex: 1,
  },
  panelPaneHidden: {
    opacity: 0,
    zIndex: 0,
  },
  panelScroll: {
    flex: 1,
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
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    ...shadows.card,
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
    paddingTop: 4,
  },
  actionMenuCardArt: {
    width: "100%",
    height: "100%",
  },
  actionMenuCardButton: {
    alignSelf: "flex-end",
  },
  cardList: {
    gap: spacing.md,
  },
  ticketGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.lg,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: typography.heading.fontSize,
    fontWeight: "800",
    flex: 1,
  },
  pointsBalanceBoard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.lg,
  },
  pointsBalanceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: spacing.xl,
    rowGap: spacing.lg,
  },
  pointsBalanceColumn: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  pointsBalanceName: {
    color: colors.inkSoft,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: "800",
    textAlign: "center",
  },
  pointsBalanceValue: {
    color: colors.ink,
    fontSize: 64,
    lineHeight: 68,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: -1.4,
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
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    ...shadows.card,
  },
  modalContent: {
    padding: spacing.lg,
    gap: spacing.md,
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

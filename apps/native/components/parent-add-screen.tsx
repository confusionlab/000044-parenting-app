"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { colors, radii, shadows, spacing, typography } from "@repo/design-tokens";
import { api } from "@repo/convex";

type PanelKey = "action" | "ticket" | "requests";
type CategoryItem = {
  id: string;
  panelType: "actions" | "tickets";
  name: string;
  parentCategoryId: string | null;
  sortOrder: number;
  status: "active" | "archived";
};
type ActionFavorite = {
  kind: "action";
  id: string;
  name: string;
  pointsAwarded: number;
  categoryId: string | null;
};
type TicketFavorite = {
  kind: "ticket";
  id: string;
  name: string;
  costPoints: number;
  pointTypeId: string;
  categoryId: string | null;
};
type FavoriteItem = ActionFavorite | TicketFavorite;

const panels: Array<{ key: PanelKey; label: string }> = [
  { key: "action", label: "Action" },
  { key: "ticket", label: "Ticket" },
  { key: "requests", label: "Requests" },
];

function formatPointsLabel(value: number) {
  return `${value} pt`;
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function matchesSearch(name: string, search: string) {
  if (!search.trim()) {
    return true;
  }
  return normalize(name).includes(normalize(search));
}

function buildCategoryMap(categories: CategoryItem[], panelType: "actions" | "tickets") {
  return categories
    .filter((category) => category.panelType === panelType && category.status === "active")
    .sort((left, right) =>
      left.sortOrder === right.sortOrder ? left.name.localeCompare(right.name) : left.sortOrder - right.sortOrder,
    );
}

function buildChildrenByParent(categories: Array<Pick<CategoryItem, "id" | "parentCategoryId">>) {
  const map = new Map<string | null, string[]>();

  for (const category of categories) {
    const bucket = map.get(category.parentCategoryId) ?? [];
    bucket.push(category.id);
    map.set(category.parentCategoryId, bucket);
  }

  return map;
}

function CategoryRow({
  name,
  open,
  depth,
  onPress,
}: {
  name: string;
  open: boolean;
  depth: number;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.categoryToggle, { paddingLeft: depth * 20 }]}>
      <Text style={styles.categoryArrow}>{open ? "v" : ">"}</Text>
      <Text style={styles.categoryTitle}>{name}</Text>
    </Pressable>
  );
}

function FavoriteCard({
  title,
  meta,
  active,
  onPress,
}: {
  title: string;
  meta: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.favoriteCard, !active ? styles.favoriteCardDisabled : null]}>
      <Text numberOfLines={2} style={styles.favoriteTitle}>
        {title}
      </Text>
      <Text style={styles.favoriteMeta}>{meta}</Text>
    </Pressable>
  );
}

function ItemRow({
  title,
  pointsLabel,
  disabled,
  onPress,
}: {
  title: string;
  pointsLabel: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={[styles.itemRow, disabled ? styles.itemRowDisabled : null]}>
      <Text numberOfLines={1} style={styles.itemTitle}>
        {title}
      </Text>
      <Text style={styles.itemPoints}>{pointsLabel}</Text>
      <Pressable disabled={disabled} onPress={onPress} style={[styles.addButton, disabled ? styles.addButtonDisabled : null]}>
        <Text style={styles.addButtonLabel}>+</Text>
      </Pressable>
    </View>
  );
}

function RequestsPanel({
  search,
  approvals,
  childNames,
  onApproveAction,
  onRejectAction,
  onApproveTicket,
  onRejectTicket,
  busyRequestId,
}: {
  search: string;
  approvals: {
    pendingActionRequests: Array<{
      requestId: string;
      childId: string;
      actionName: string;
      noteText: string | null;
    }>;
    pendingTicketRequests: Array<{
      requestId: string;
      childId: string;
      ticketName: string;
      costPoints: number;
    }>;
  };
  childNames: Record<string, string>;
  onApproveAction: (requestId: string) => Promise<unknown>;
  onRejectAction: (requestId: string) => Promise<unknown>;
  onApproveTicket: (requestId: string) => Promise<unknown>;
  onRejectTicket: (requestId: string) => Promise<unknown>;
  busyRequestId: string | null;
}) {
  const filteredActionRequests = approvals.pendingActionRequests.filter((request) =>
    matchesSearch(`${request.actionName} ${childNames[request.childId] ?? ""}`, search),
  );
  const filteredTicketRequests = approvals.pendingTicketRequests.filter((request) =>
    matchesSearch(`${request.ticketName} ${childNames[request.childId] ?? ""}`, search),
  );

  return (
    <View style={styles.panelStack}>
      <View style={styles.categoriesCard}>
        <Text style={styles.sectionLabel}>Action requests</Text>
        {filteredActionRequests.length === 0 ? <Text style={styles.emptyText}>No pending action requests.</Text> : null}
        {filteredActionRequests.map((request) => {
          const busy = busyRequestId === request.requestId;
          return (
            <View key={request.requestId} style={styles.requestCard}>
              <View style={styles.requestHeader}>
                <Text style={styles.requestTitle}>{request.actionName}</Text>
                <Text style={styles.requestMeta}>{childNames[request.childId] ?? "Child"}</Text>
              </View>
              <Text style={styles.requestNote}>{request.noteText || "No note"}</Text>
              <View style={styles.requestActions}>
                <Pressable onPress={() => void onApproveAction(request.requestId)} style={styles.requestApproveButton}>
                  <Text style={styles.requestApproveLabel}>{busy ? "..." : "Approve"}</Text>
                </Pressable>
                <Pressable onPress={() => void onRejectAction(request.requestId)} style={styles.requestRejectButton}>
                  <Text style={styles.requestRejectLabel}>Reject</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.categoriesCard}>
        <Text style={styles.sectionLabel}>Ticket requests</Text>
        {filteredTicketRequests.length === 0 ? <Text style={styles.emptyText}>No pending ticket requests.</Text> : null}
        {filteredTicketRequests.map((request) => {
          const busy = busyRequestId === request.requestId;
          return (
            <View key={request.requestId} style={styles.requestCard}>
              <View style={styles.requestHeader}>
                <Text style={styles.requestTitle}>{request.ticketName}</Text>
                <Text style={styles.requestMeta}>{childNames[request.childId] ?? "Child"}</Text>
              </View>
              <Text style={styles.requestNote}>{formatPointsLabel(request.costPoints)}</Text>
              <View style={styles.requestActions}>
                <Pressable onPress={() => void onApproveTicket(request.requestId)} style={styles.requestApproveButton}>
                  <Text style={styles.requestApproveLabel}>{busy ? "..." : "Approve"}</Text>
                </Pressable>
                <Pressable onPress={() => void onRejectTicket(request.requestId)} style={styles.requestRejectButton}>
                  <Text style={styles.requestRejectLabel}>Reject</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function CategoryPanel({
  panelType,
  search,
  categories,
  favorites,
  openMap,
  setOpenMap,
  onAddAction,
  onAddTicket,
  selectedChildBalanceLabelByPointType,
  actionAvailabilityById,
  ticketAvailabilityById,
}: {
  panelType: "actions" | "tickets";
  search: string;
  categories: CategoryItem[];
  favorites: FavoriteItem[];
  openMap: Record<string, boolean>;
  setOpenMap: (updater: (current: Record<string, boolean>) => Record<string, boolean>) => void;
  onAddAction: (actionId: string) => void;
  onAddTicket: (ticketId: string) => void;
  selectedChildBalanceLabelByPointType: Record<string, string>;
  actionAvailabilityById: Record<string, { allowed: boolean } | undefined>;
  ticketAvailabilityById: Record<string, { allowed: boolean } | undefined>;
}) {
  const filteredCategories = buildCategoryMap(categories, panelType);
  const categoriesById = new Map(filteredCategories.map((category) => [category.id, category]));
  const childrenByParent = buildChildrenByParent(filteredCategories);
  const filteredFavorites = favorites.filter((favorite) => matchesSearch(favorite.name, search)).slice(0, 8);

  const actionItems =
    panelType === "actions"
      ? favorites.filter((item): item is ActionFavorite => item.kind === "action")
      : [];
  const ticketItems =
    panelType === "tickets"
      ? favorites.filter((item): item is TicketFavorite => item.kind === "ticket")
      : [];

  const uncategorizedActionItems = actionItems.filter((item) => item.categoryId === null && matchesSearch(item.name, search));
  const uncategorizedTicketItems = ticketItems.filter((item) => item.categoryId === null && matchesSearch(item.name, search));
  const uncategorizedItems = panelType === "actions" ? uncategorizedActionItems : uncategorizedTicketItems;

  function renderCategory(categoryId: string, depth: number): ReactElement | null {
    const category = categoriesById.get(categoryId);
    if (!category) {
      return null;
    }

    const nestedCategoryIds = childrenByParent.get(category.id) ?? [];
    const categoryActions = actionItems.filter(
      (item) => item.categoryId === category.id && matchesSearch(item.name, search),
    );
    const categoryTickets = ticketItems.filter(
      (item) => item.categoryId === category.id && matchesSearch(item.name, search),
    );
    const categoryItems = panelType === "actions" ? categoryActions : categoryTickets;
    const nestedResults = nestedCategoryIds
      .map((nestedCategoryId) => renderCategory(nestedCategoryId, depth + 1))
      .filter(Boolean);

    if (!categoryItems.length && nestedResults.length === 0 && !matchesSearch(category.name, search)) {
      return null;
    }

    const open = openMap[category.id] ?? false;

    return (
      <View key={category.id} style={styles.categoryGroup}>
        <CategoryRow
          name={category.name}
          open={open}
          depth={depth}
          onPress={() =>
            setOpenMap((current) => ({
              ...current,
              [category.id]: !current[category.id],
            }))
          }
        />
        {open ? (
          <View style={styles.categoryContent}>
            {panelType === "actions"
              ? categoryActions.map((item) => (
                  <ItemRow
                    key={item.id}
                    title={item.name}
                    pointsLabel={formatPointsLabel(item.pointsAwarded)}
                    disabled={actionAvailabilityById[item.id]?.allowed === false}
                    onPress={() => onAddAction(item.id)}
                  />
                ))
              : categoryTickets.map((item) => (
                  <ItemRow
                    key={item.id}
                    title={item.name}
                    pointsLabel={formatPointsLabel(item.costPoints)}
                    disabled={ticketAvailabilityById[item.id]?.allowed === false}
                    onPress={() => onAddTicket(item.id)}
                  />
                ))}
            {nestedResults}
          </View>
        ) : null}
      </View>
    );
  }

  const rootCategories = childrenByParent.get(null) ?? [];

  return (
    <View style={styles.panelStack}>
      <View>
        <Text style={styles.sectionLabel}>Favorites</Text>
        <View style={styles.favoriteGrid}>
          {filteredFavorites.map((favorite) => {
            const disabled =
              favorite.kind === "action"
                ? actionAvailabilityById[favorite.id]?.allowed === false
                : ticketAvailabilityById[favorite.id]?.allowed === false;
            const meta =
              favorite.kind === "action"
                ? formatPointsLabel(favorite.pointsAwarded)
                : `${formatPointsLabel(favorite.costPoints)}  ${selectedChildBalanceLabelByPointType[favorite.pointTypeId] ?? ""}`;

            return (
              <FavoriteCard
                key={favorite.id}
                title={favorite.name}
                meta={meta.trim()}
                active={!disabled}
                onPress={() => (favorite.kind === "action" ? onAddAction(favorite.id) : onAddTicket(favorite.id))}
              />
            );
          })}
        </View>
      </View>

      <View>
        <Text style={styles.sectionLabel}>Categories</Text>
        <View style={styles.categoriesCard}>
          {rootCategories.map((categoryId) => renderCategory(categoryId, 0))}
          {uncategorizedItems.length ? (
            <View style={styles.categoryGroup}>
              <CategoryRow
                name="More"
                open={openMap.uncategorized ?? true}
                depth={0}
                onPress={() =>
                  setOpenMap((current) => ({
                    ...current,
                    uncategorized: !current.uncategorized,
                  }))
                }
              />
              {openMap.uncategorized ?? true ? (
                <View style={styles.categoryContent}>
                  {panelType === "actions"
                    ? uncategorizedActionItems.map((item) => (
                        <ItemRow
                          key={item.id}
                          title={item.name}
                          pointsLabel={formatPointsLabel(item.pointsAwarded)}
                          disabled={actionAvailabilityById[item.id]?.allowed === false}
                          onPress={() => onAddAction(item.id)}
                        />
                      ))
                    : uncategorizedTicketItems.map((item) => (
                        <ItemRow
                          key={item.id}
                          title={item.name}
                          pointsLabel={formatPointsLabel(item.costPoints)}
                          disabled={ticketAvailabilityById[item.id]?.allowed === false}
                          onPress={() => onAddTicket(item.id)}
                        />
                      ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function TopTabs({
  activePanel,
  onChange,
}: {
  activePanel: PanelKey;
  onChange: (panel: PanelKey) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topTabsScroll}>
      <View style={styles.topTabsRow}>
        {panels.map((panel) => {
          const active = panel.key === activePanel;
          return (
            <Pressable
              key={panel.key}
              onPress={() => onChange(panel.key)}
              style={[styles.topTab, active ? styles.topTabActive : null]}
            >
              <Text style={[styles.topTabLabel, active ? styles.topTabLabelActive : null]}>{panel.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function ParentAddScreen({
  familyId,
  selectedChildId,
  onSelectChildId,
  onEnterKidMode,
}: {
  familyId: string;
  selectedChildId: string | null;
  onSelectChildId: (childId: string) => void;
  onEnterKidMode: (childId: string) => Promise<void>;
}) {
  const dashboard = useQuery(api.dashboard.parentDashboard, { familyId });
  const approvals = useQuery(api.dashboard.pendingApprovals, { familyId });
  const logAction = useMutation(api.events.logAction);
  const purchaseTicket = useMutation(api.events.purchaseTicket);
  const approveActionRequest = useMutation(api.events.approveActionRequest);
  const rejectActionRequest = useMutation(api.events.rejectActionRequest);
  const approveTicketRequest = useMutation(api.events.approveTicketRequest);
  const rejectTicketRequest = useMutation(api.events.rejectTicketRequest);
  const pagerRef = useRef<ScrollView>(null);
  const [activePanel, setActivePanel] = useState<PanelKey>("action");
  const [panelWidth, setPanelWidth] = useState(0);
  const [searchByPanel, setSearchByPanel] = useState<Record<PanelKey, string>>({
    action: "",
    ticket: "",
    requests: "",
  });
  const [actionAddedCount, setActionAddedCount] = useState(0);
  const [ticketAddedCount, setTicketAddedCount] = useState(0);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [openActionCategories, setOpenActionCategories] = useState<Record<string, boolean>>({});
  const [openTicketCategories, setOpenTicketCategories] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!dashboard?.children.length) {
      return;
    }
    if (!selectedChildId || !dashboard.children.some((child) => child.id === selectedChildId)) {
      onSelectChildId(dashboard.children[0]!.id);
    }
  }, [dashboard, onSelectChildId, selectedChildId]);

  useEffect(() => {
    if (!dashboard) {
      return;
    }

    setOpenActionCategories((current) => {
      if (Object.keys(current).length > 0) {
        return current;
      }
      return Object.fromEntries(
        dashboard.categories
          .filter((category) => category.panelType === "actions" && category.parentCategoryId === null)
          .map((category, index) => [category.id, index === 0]),
      );
    });

    setOpenTicketCategories((current) => {
      if (Object.keys(current).length > 0) {
        return current;
      }
      return Object.fromEntries(
        dashboard.categories
          .filter((category) => category.panelType === "tickets" && category.parentCategoryId === null)
          .map((category, index) => [category.id, index === 0]),
      );
    });
  }, [dashboard]);

  if (!dashboard || !approvals) {
    return (
      <View style={styles.loadingWrap}>
        <Text style={styles.loadingText}>Loading add view...</Text>
      </View>
    );
  }

  const selectedChild = dashboard.children.find((child) => child.id === selectedChildId) ?? dashboard.children[0] ?? null;
  if (!selectedChild) {
    return (
      <View style={styles.loadingWrap}>
        <Text style={styles.loadingText}>Add a child to start using the parent view.</Text>
      </View>
    );
  }

  const childNames = Object.fromEntries(dashboard.children.map((child) => [child.id, child.name]));
  const childBalances = dashboard.balancesByChild[selectedChild.id] ?? {};
  const balanceLabelByPointType = Object.fromEntries(
    dashboard.pointTypes.map((pointType) => [pointType.id, `${childBalances[pointType.id] ?? 0} ${pointType.name}`]),
  );
  const actionFavorites = dashboard.actions
    .filter((action) => action.status === "active")
    .sort((left, right) =>
      left.sortOrder === right.sortOrder ? left.name.localeCompare(right.name) : left.sortOrder - right.sortOrder,
    )
    .map((action) => ({
      kind: "action" as const,
      id: action.id,
      name: action.name,
      pointsAwarded: action.pointsAwarded,
      categoryId: action.categoryId,
    }));
  const ticketFavorites = dashboard.tickets
    .filter((ticket) => ticket.status === "active")
    .sort((left, right) =>
      left.sortOrder === right.sortOrder ? left.name.localeCompare(right.name) : left.sortOrder - right.sortOrder,
    )
    .map((ticket) => ({
      kind: "ticket" as const,
      id: ticket.id,
      name: ticket.name,
      costPoints: ticket.costPoints,
      pointTypeId: ticket.pointTypeId,
      categoryId: ticket.categoryId,
    }));
  const search = searchByPanel[activePanel];
  const pageWidth = panelWidth > 0 ? panelWidth - spacing.lg * 2 : undefined;

  function scrollToPanel(panel: PanelKey) {
    setActivePanel(panel);
    const index = panels.findIndex((item) => item.key === panel);
    if (pagerRef.current && panelWidth > 0 && index >= 0) {
      pagerRef.current.scrollTo({ x: panelWidth * index, animated: true });
    }
  }

  function handlePagerScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (panelWidth <= 0) {
      return;
    }
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / panelWidth);
    const nextPanel = panels[nextIndex]?.key;
    if (nextPanel) {
      setActivePanel(nextPanel);
    }
  }

  function handleLayout(event: LayoutChangeEvent) {
    const nextWidth = event.nativeEvent.layout.width;
    if (!nextWidth || nextWidth === panelWidth) {
      return;
    }
    setPanelWidth(nextWidth);
  }

  async function handleAddAction(actionId: string) {
    await logAction({
      familyId,
      childIds: [selectedChild.id],
      actionDefinitionId: actionId,
      idempotencyKey: `${Date.now()}-${actionId}-${selectedChild.id}`,
    });
    setActionAddedCount((count) => count + 1);
  }

  async function handleAddTicket(ticketId: string) {
    await purchaseTicket({
      familyId,
      childId: selectedChild.id,
      ticketDefinitionId: ticketId,
    });
    setTicketAddedCount((count) => count + 1);
  }

  async function runRequestAction(requestId: string, action: () => Promise<unknown>) {
    setBusyRequestId(requestId);
    try {
      await action();
    } finally {
      setBusyRequestId(null);
    }
  }

  const summaryText =
    activePanel === "ticket"
      ? `${ticketAddedCount} Tickets Added`
      : activePanel === "requests"
        ? `${approvals.pendingActionRequests.length + approvals.pendingTicketRequests.length} Requests Pending`
        : `${actionAddedCount} Actions Added`;

  return (
    <View style={styles.root} onLayout={handleLayout}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.screenTitle}>Add</Text>

        <View style={styles.childRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.childScroll}>
            <View style={styles.childPillsRow}>
              {dashboard.children.map((child) => {
                const active = child.id === selectedChild.id;
                return (
                  <Pressable
                    key={child.id}
                    onPress={() => onSelectChildId(child.id)}
                    style={[styles.childPill, active ? styles.childPillActive : null]}
                  >
                    <Text style={[styles.childPillLabel, active ? styles.childPillLabelActive : null]}>{child.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <Pressable onPress={() => void onEnterKidMode(selectedChild.id)} style={styles.kidModeButton}>
            <Text style={styles.kidModeLabel}>Kid mode</Text>
          </Pressable>
        </View>

        <TopTabs activePanel={activePanel} onChange={scrollToPanel} />

        <View style={styles.searchWrap}>
          <TextInput
            value={search}
            onChangeText={(value) => setSearchByPanel((current) => ({ ...current, [activePanel]: value }))}
            placeholder="Search"
            placeholderTextColor="rgba(15, 15, 15, 0.45)"
            style={styles.searchInput}
          />
        </View>

        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          onMomentumScrollEnd={handlePagerScrollEnd}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pagerContent}
        >
          <View style={[styles.page, panelWidth ? { width: panelWidth } : null]}>
            <View style={[styles.pageInner, pageWidth ? { width: pageWidth } : null]}>
              <CategoryPanel
                panelType="actions"
                search={searchByPanel.action}
                categories={dashboard.categories}
                favorites={actionFavorites}
                openMap={openActionCategories}
                setOpenMap={setOpenActionCategories}
                onAddAction={(actionId) => void handleAddAction(actionId)}
                onAddTicket={() => {}}
                selectedChildBalanceLabelByPointType={balanceLabelByPointType}
                actionAvailabilityById={dashboard.actionAvailabilityByChild[selectedChild.id] ?? {}}
                ticketAvailabilityById={{}}
              />
            </View>
          </View>

          <View style={[styles.page, panelWidth ? { width: panelWidth } : null]}>
            <View style={[styles.pageInner, pageWidth ? { width: pageWidth } : null]}>
              <CategoryPanel
                panelType="tickets"
                search={searchByPanel.ticket}
                categories={dashboard.categories}
                favorites={ticketFavorites}
                openMap={openTicketCategories}
                setOpenMap={setOpenTicketCategories}
                onAddAction={() => {}}
                onAddTicket={(ticketId) => void handleAddTicket(ticketId)}
                selectedChildBalanceLabelByPointType={balanceLabelByPointType}
                actionAvailabilityById={{}}
                ticketAvailabilityById={dashboard.ticketAvailabilityByChild[selectedChild.id] ?? {}}
              />
            </View>
          </View>

          <View style={[styles.page, panelWidth ? { width: panelWidth } : null]}>
            <View style={[styles.pageInner, pageWidth ? { width: pageWidth } : null]}>
              <RequestsPanel
                search={searchByPanel.requests}
                approvals={approvals}
                childNames={childNames}
                busyRequestId={busyRequestId}
                onApproveAction={(requestId) =>
                  runRequestAction(requestId, () => approveActionRequest({ familyId, requestEventId: requestId }))
                }
                onRejectAction={(requestId) =>
                  runRequestAction(requestId, () =>
                    rejectActionRequest({ familyId, requestEventId: requestId, reason: "Not this time" }),
                  )
                }
                onApproveTicket={(requestId) =>
                  runRequestAction(requestId, () => approveTicketRequest({ familyId, requestEventId: requestId }))
                }
                onRejectTicket={(requestId) =>
                  runRequestAction(requestId, () =>
                    rejectTicketRequest({ familyId, requestEventId: requestId, reason: "Try later" }),
                  )
                }
              />
            </View>
          </View>
        </ScrollView>
      </ScrollView>

      <View style={styles.summaryPill}>
        <Text style={styles.summaryPillLabel}>{summaryText}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: "relative",
  },
  loadingWrap: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: "center",
  },
  loadingText: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 180,
    gap: spacing.lg,
  },
  screenTitle: {
    color: colors.ink,
    fontSize: 42,
    fontWeight: "800",
    letterSpacing: -1.2,
  },
  childRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  childScroll: {
    flexGrow: 1,
  },
  childPillsRow: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  childPill: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  childPillActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  childPillLabel: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  childPillLabelActive: {
    color: colors.paperStrong,
  },
  kidModeButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.sun,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...shadows.card,
  },
  kidModeLabel: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  topTabsScroll: {
    paddingRight: spacing.md,
  },
  topTabsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  topTab: {
    minWidth: 132,
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  topTabActive: {
    backgroundColor: colors.coral,
    borderColor: colors.coral,
    ...shadows.card,
  },
  topTabLabel: {
    color: colors.inkSoft,
    fontSize: 21,
    fontWeight: "600",
    textAlign: "center",
  },
  topTabLabelActive: {
    color: colors.paperStrong,
  },
  searchWrap: {
    borderRadius: 28,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.lg,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  searchInput: {
    color: colors.ink,
    fontSize: 22,
    paddingVertical: 15,
  },
  pagerContent: {
    alignItems: "flex-start",
  },
  page: {
    justifyContent: "flex-start",
    alignItems: "flex-start",
  },
  pageInner: {
    maxWidth: "100%",
  },
  panelStack: {
    gap: spacing.lg,
    width: "100%",
  },
  sectionLabel: {
    marginBottom: spacing.sm,
    color: colors.ink,
    fontSize: 20,
    fontWeight: "700",
  },
  favoriteGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    width: "100%",
  },
  favoriteCard: {
    width: 132,
    height: 112,
    borderRadius: 28,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  favoriteCardDisabled: {
    opacity: 0.5,
  },
  favoriteTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  favoriteMeta: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  categoriesCard: {
    width: "100%",
    maxWidth: "100%",
    alignSelf: "stretch",
    overflow: "hidden",
    borderRadius: radii.lg,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  categoryGroup: {
    gap: spacing.sm,
    width: "100%",
  },
  categoryToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 6,
  },
  categoryArrow: {
    color: colors.coral,
    fontSize: 18,
    fontWeight: "700",
    width: 16,
  },
  categoryTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  categoryContent: {
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingBottom: spacing.sm,
    width: "100%",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    width: "100%",
    maxWidth: "100%",
    alignSelf: "stretch",
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingLeft: spacing.md,
    paddingRight: 14,
    paddingVertical: 14,
  },
  itemRowDisabled: {
    opacity: 0.5,
  },
  itemTitle: {
    flex: 1,
    flexShrink: 1,
    color: colors.ink,
    fontSize: 17,
    fontWeight: "600",
  },
  itemPoints: {
    color: colors.inkSoft,
    fontSize: 15,
    fontWeight: "700",
  },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.sun,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.card,
  },
  addButtonDisabled: {
    backgroundColor: "#e3d0a1",
  },
  addButtonLabel: {
    color: colors.ink,
    fontSize: 34,
    lineHeight: 34,
    fontWeight: "700",
    marginTop: -2,
  },
  requestCard: {
    gap: spacing.sm,
    backgroundColor: colors.paper,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  requestHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  requestTitle: {
    flex: 1,
    color: colors.ink,
    fontSize: 18,
    fontWeight: "600",
  },
  requestMeta: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  requestNote: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
  },
  requestActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  requestApproveButton: {
    flex: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.coral,
    paddingVertical: 12,
    alignItems: "center",
  },
  requestApproveLabel: {
    color: "#ffffff",
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  requestRejectButton: {
    flex: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    alignItems: "center",
  },
  requestRejectLabel: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  emptyText: {
    color: colors.inkSoft,
    fontSize: typography.body.fontSize,
    paddingVertical: spacing.sm,
  },
  summaryPill: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 116,
    alignItems: "center",
    pointerEvents: "none",
  },
  summaryPillLabel: {
    minWidth: 240,
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    color: colors.ink,
    fontSize: 18,
    fontWeight: "700",
    overflow: "hidden",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    textAlign: "center",
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
});

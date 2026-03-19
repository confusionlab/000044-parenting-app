"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState, type ReactElement } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { colors, radii, shadows, spacing, typography } from "@repo/design-tokens";
import { api } from "@repo/convex";
import {
  AppButton,
  AppText as Text,
  AppTextInput as TextInput,
  PaperPanel,
} from "@repo/ui-native";

import { ParentScreenHeader, ParentScreenInset, parentScreenHorizontalPadding } from "./parent-screen-layout";
import { SegmentedPager, type SegmentedPagerTab } from "./segmented-pager";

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
  pointTypeName: string;
  categoryId: string | null;
};
type FavoriteItem = ActionFavorite | TicketFavorite;
type PendingEntry = {
  id: string;
  childId: string;
  itemId: string;
  name: string;
  pointsLabel: string;
};

function formatPointsLabel(value: number) {
  return `${value} pt`;
}

function formatTypedPointsLabel(value: number, pointTypeName: string) {
  return `${value} ${pointTypeName}`;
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

function groupPendingEntries(entries: PendingEntry[]) {
  const groups = new Map<
    string,
    {
      itemId: string;
      name: string;
      pointsLabel: string;
      quantity: number;
    }
  >();

  for (const entry of entries) {
    const key = entry.itemId;
    const current = groups.get(key);
    if (current) {
      current.quantity += 1;
      continue;
    }
    groups.set(key, {
      itemId: entry.itemId,
      name: entry.name,
      pointsLabel: entry.pointsLabel,
      quantity: 1,
    });
  }

  return [...groups.values()];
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
      <Text style={styles.categoryArrow}>{open ? "▼" : "▶"}</Text>
      <Text style={styles.categoryTitle}>{name}</Text>
    </Pressable>
  );
}

function FavoriteCard({
  title,
  meta,
  active,
  disabled,
  onPress,
}: {
  title: string;
  meta: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={styles.favoriteCardPressable}
    >
      <PaperPanel style={[styles.favoriteCard, !active ? styles.favoriteCardDisabled : null]}>
        <Text numberOfLines={2} style={styles.favoriteTitle}>
          {title}
        </Text>
        <Text style={styles.favoriteMeta}>{meta}</Text>
      </PaperPanel>
    </Pressable>
  );
}

function ItemRow({
  title,
  pointsLabel,
  disabled,
  actionLabel = "+",
  onPress,
}: {
  title: string;
  pointsLabel: string;
  disabled?: boolean;
  actionLabel?: string;
  onPress: () => void;
}) {
  return (
    <View style={[styles.itemRow, disabled ? styles.itemRowDisabled : null]}>
      <Text numberOfLines={1} style={styles.itemTitle}>
        {title}
      </Text>
      <Text style={styles.itemPoints}>{pointsLabel}</Text>
      <AppButton
        accessibilityLabel={actionLabel === "cart" ? `Add ${title} ticket` : `Add ${title}`}
        disabled={disabled}
        onPress={onPress}
        tone="ghost"
        size="sm"
        shape="circle"
        style={styles.addButton}
        leading={
          <Text style={[styles.addButtonIcon, actionLabel === "cart" ? styles.addButtonIconCart : null]}>
            {actionLabel === "cart" ? "🛒" : actionLabel}
          </Text>
        }
      />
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
      pointTypeName: string;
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
      <View style={styles.requestSection}>
        <Text style={styles.sectionLabel}>Action requests</Text>
        {filteredActionRequests.length === 0 ? <Text style={styles.emptyText}>No pending action requests.</Text> : null}
        {filteredActionRequests.map((request) => {
          const busy = busyRequestId === request.requestId;
          return (
            <PaperPanel key={request.requestId} style={styles.requestCard}>
              <View style={styles.requestHeader}>
                <Text style={styles.requestTitle}>{request.actionName}</Text>
                <Text style={styles.requestMeta}>{childNames[request.childId] ?? "Child"}</Text>
              </View>
              <Text style={styles.requestNote}>{request.noteText || "No note"}</Text>
              <View style={styles.requestActions}>
                <AppButton
                  fill
                  size="sm"
                  tone="accent"
                  label={busy ? "..." : "Approve"}
                  onPress={() => void onApproveAction(request.requestId)}
                  style={styles.requestActionButton}
                />
                <AppButton
                  fill
                  size="sm"
                  tone="ghost"
                  label="Reject"
                  onPress={() => void onRejectAction(request.requestId)}
                  style={styles.requestActionButton}
                />
              </View>
            </PaperPanel>
          );
        })}
      </View>

      <View style={styles.requestSection}>
        <Text style={styles.sectionLabel}>Ticket requests</Text>
        {filteredTicketRequests.length === 0 ? <Text style={styles.emptyText}>No pending ticket requests.</Text> : null}
        {filteredTicketRequests.map((request) => {
          const busy = busyRequestId === request.requestId;
          return (
            <PaperPanel key={request.requestId} style={styles.requestCard}>
              <View style={styles.requestHeader}>
                <Text style={styles.requestTitle}>{request.ticketName}</Text>
                <Text style={styles.requestMeta}>{childNames[request.childId] ?? "Child"}</Text>
              </View>
              <Text style={styles.requestNote}>{formatTypedPointsLabel(request.costPoints, request.pointTypeName)}</Text>
              <View style={styles.requestActions}>
                <AppButton
                  fill
                  size="sm"
                  tone="accent"
                  label={busy ? "..." : "Approve"}
                  onPress={() => void onApproveTicket(request.requestId)}
                  style={styles.requestActionButton}
                />
                <AppButton
                  fill
                  size="sm"
                  tone="ghost"
                  label="Reject"
                  onPress={() => void onRejectTicket(request.requestId)}
                  style={styles.requestActionButton}
                />
              </View>
            </PaperPanel>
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
                    pointsLabel={formatTypedPointsLabel(item.costPoints, item.pointTypeName)}
                    actionLabel="cart"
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
                : `${formatTypedPointsLabel(favorite.costPoints, favorite.pointTypeName)}  ${selectedChildBalanceLabelByPointType[favorite.pointTypeId] ?? ""}`;

            return (
              <FavoriteCard
                key={favorite.id}
                title={favorite.name}
                meta={meta.trim()}
                active={!disabled}
                disabled={disabled}
                onPress={() => (favorite.kind === "action" ? onAddAction(favorite.id) : onAddTicket(favorite.id))}
              />
            );
          })}
        </View>
      </View>

      <View>
        <Text style={styles.sectionLabel}>Categories</Text>
        <View style={styles.categoriesSection}>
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
                          pointsLabel={formatTypedPointsLabel(item.costPoints, item.pointTypeName)}
                          actionLabel="cart"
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

export function ParentAddScreen({
  familyId,
  selectedChildId,
  onSelectChildId,
  bottomNavOffset,
}: {
  familyId: string;
  selectedChildId: string | null;
  onSelectChildId: (childId: string) => void;
  bottomNavOffset: number;
}) {
  const dashboard = useQuery(api.dashboard.parentDashboard, { familyId });
  const approvals = useQuery(api.dashboard.pendingApprovals, { familyId });
  const logAction = useMutation(api.events.logAction);
  const purchaseTicket = useMutation(api.events.purchaseTicket);
  const approveActionRequest = useMutation(api.events.approveActionRequest);
  const rejectActionRequest = useMutation(api.events.rejectActionRequest);
  const approveTicketRequest = useMutation(api.events.approveTicketRequest);
  const rejectTicketRequest = useMutation(api.events.rejectTicketRequest);
  const [activePanel, setActivePanel] = useState<PanelKey>("action");
  const [searchByPanel, setSearchByPanel] = useState<Record<PanelKey, string>>({
    action: "",
    ticket: "",
    requests: "",
  });
  const [pendingEntries, setPendingEntries] = useState<PendingEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [submittingCart, setSubmittingCart] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [ticketToConfirmId, setTicketToConfirmId] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [submittingTicket, setSubmittingTicket] = useState(false);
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

  useEffect(() => {
    if (activePanel !== "action") {
      setCartOpen(false);
    }
  }, [activePanel]);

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
  const selectedTicketAvailabilityById = dashboard.ticketAvailabilityByChild[selectedChild.id] ?? {};
  const pointTypeNameById = Object.fromEntries(dashboard.pointTypes.map((pointType) => [pointType.id, pointType.name]));
  const balanceLabelByPointType = Object.fromEntries(
    dashboard.pointTypes.map((pointType) => [pointType.id, `${childBalances[pointType.id] ?? 0} available`]),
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
      pointTypeName: pointTypeNameById[ticket.pointTypeId] ?? "points",
      categoryId: ticket.categoryId,
    }));
  const search = searchByPanel[activePanel];
  const selectedChildEntries = pendingEntries.filter((entry) => entry.childId === selectedChild.id);
  const groupedSelectedChildEntries = groupPendingEntries(selectedChildEntries);
  const ticketToConfirm = ticketToConfirmId ? ticketFavorites.find((ticket) => ticket.id === ticketToConfirmId) ?? null : null;

  function stageAction(actionId: string) {
    const action = actionFavorites.find((item) => item.id === actionId);
    if (!action) {
      return;
    }
    setSubmitError(null);
    setPendingEntries((current) => [
      ...current,
      {
        id: `${Date.now()}-${actionId}-${current.length}`,
        childId: selectedChild.id,
        itemId: actionId,
        name: action.name,
        pointsLabel: formatPointsLabel(action.pointsAwarded),
      },
    ]);
  }

  function openTicketConfirm(ticketId: string) {
    const ticket = ticketFavorites.find((item) => item.id === ticketId);
    if (!ticket) {
      return;
    }
    if (selectedTicketAvailabilityById[ticket.id]?.allowed === false) {
      return;
    }
    setTicketError(null);
    setTicketToConfirmId(ticketId);
  }

  async function runRequestAction(requestId: string, action: () => Promise<unknown>) {
    setBusyRequestId(requestId);
    try {
      await action();
    } finally {
      setBusyRequestId(null);
    }
  }

  async function submitCart() {
    if (selectedChildEntries.length === 0 || submittingCart) {
      return;
    }

    setSubmittingCart(true);
    setSubmitError(null);
    const processedIds: string[] = [];

    try {
      for (const entry of selectedChildEntries) {
        await logAction({
          familyId,
          childIds: [entry.childId],
          actionDefinitionId: entry.itemId,
          idempotencyKey: `${entry.id}-${entry.itemId}-${entry.childId}`,
        });
        processedIds.push(entry.id);
      }

      setPendingEntries((current) => current.filter((entry) => !processedIds.includes(entry.id)));
      setCartOpen(false);
    } catch (error) {
      setPendingEntries((current) => current.filter((entry) => !processedIds.includes(entry.id)));
      setSubmitError(error instanceof Error ? error.message : "Could not submit cart.");
    } finally {
      setSubmittingCart(false);
    }
  }

  async function confirmTicketPurchase() {
    if (!ticketToConfirm || submittingTicket) {
      return;
    }

    setSubmittingTicket(true);
    setTicketError(null);

    try {
      await purchaseTicket({
        familyId,
        childId: selectedChild.id,
        ticketDefinitionId: ticketToConfirm.id,
      });
      setTicketToConfirmId(null);
    } catch (error) {
      setTicketError(error instanceof Error ? error.message : "Could not buy ticket.");
    } finally {
      setSubmittingTicket(false);
    }
  }

  function removeGroupedEntries(itemId: string) {
    setPendingEntries((current) =>
      current.filter((entry) => !(entry.childId === selectedChild.id && entry.itemId === itemId)),
    );
  }

  const summaryText =
    activePanel === "requests"
      ? `${approvals.pendingActionRequests.length + approvals.pendingTicketRequests.length} Requests Pending`
      : activePanel === "action" && selectedChildEntries.length > 0
        ? `Cart ${selectedChildEntries.length}`
        : "Cart 0";
  const pagerTabs: Array<SegmentedPagerTab<PanelKey>> = [
    {
      key: "action",
      label: "Action",
      icon: "+",
      content: (
        <CategoryPanel
          panelType="actions"
          search={searchByPanel.action}
          categories={dashboard.categories}
          favorites={actionFavorites}
          openMap={openActionCategories}
          setOpenMap={setOpenActionCategories}
          onAddAction={stageAction}
          onAddTicket={() => {}}
          selectedChildBalanceLabelByPointType={balanceLabelByPointType}
          actionAvailabilityById={dashboard.actionAvailabilityByChild[selectedChild.id] ?? {}}
          ticketAvailabilityById={{}}
        />
      ),
    },
    {
      key: "ticket",
      label: "Ticket",
      icon: "#",
      content: (
        <CategoryPanel
          panelType="tickets"
          search={searchByPanel.ticket}
          categories={dashboard.categories}
          favorites={ticketFavorites}
          openMap={openTicketCategories}
          setOpenMap={setOpenTicketCategories}
          onAddAction={() => {}}
          onAddTicket={openTicketConfirm}
          selectedChildBalanceLabelByPointType={balanceLabelByPointType}
          actionAvailabilityById={{}}
          ticketAvailabilityById={selectedTicketAvailabilityById}
        />
      ),
    },
    {
      key: "requests",
      label: "Requests",
      icon: "",
      content: (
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
      ),
    },
  ];

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomNavOffset + 112 }]}
        showsVerticalScrollIndicator={false}
      >
        <ParentScreenHeader title="Add" />

        {dashboard.children.length > 1 ? (
          <ParentScreenInset>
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
            </View>
          </ParentScreenInset>
        ) : null}

        <SegmentedPager
          tabs={pagerTabs}
          activeKey={activePanel}
          onChange={setActivePanel}
          pagerStyle={styles.segmentedPager}
          tabBarContainerStyle={styles.topTabsScroll}
          tabBarContentStyle={styles.topTabsRow}
          tabStyle={styles.topTab}
          activeTabStyle={styles.topTabActive}
          tabLabelStyle={styles.topTabLabel}
          activeTabLabelStyle={styles.topTabLabelActive}
          betweenContent={
            <ParentScreenInset>
            <View style={styles.searchWrap}>
                <PaperPanel radius={28} style={styles.searchPanel}>
                  <TextInput
                    value={search}
                    onChangeText={(value) => setSearchByPanel((current) => ({ ...current, [activePanel]: value }))}
                    placeholder="Search"
                    placeholderTextColor="rgba(15, 15, 15, 0.45)"
                    style={styles.searchInput}
                  />
                </PaperPanel>
              </View>
            </ParentScreenInset>
          }
          pageInnerStyle={styles.pageInner}
        />
      </ScrollView>

      {activePanel === "action" ? (
        <Pressable onPress={() => setCartOpen((current) => !current)} style={[styles.summaryPill, { bottom: bottomNavOffset + 16 }]}>
          <Text style={styles.summaryPillLabel}>{summaryText}</Text>
        </Pressable>
      ) : activePanel === "requests" ? (
        <View style={[styles.summaryPill, { bottom: bottomNavOffset + 16 }]}>
          <Text style={styles.summaryPillLabel}>{summaryText}</Text>
        </View>
      ) : null}

      {activePanel === "action" && cartOpen ? (
        <View style={[styles.cartSheet, { bottom: bottomNavOffset + 16 }]}>
          <PaperPanel style={styles.cartCard}>
            <View style={styles.cartHeader}>
              <View style={{ gap: 4 }}>
                <Text style={styles.cartTitle}>Submission list</Text>
                <Text style={styles.cartSubtitle}>{selectedChild.name}</Text>
              </View>
              <AppButton label="Close" onPress={() => setCartOpen(false)} tone="ghost" size="sm" />
            </View>

            <ScrollView style={styles.cartList} contentContainerStyle={styles.cartListContent}>
              {groupedSelectedChildEntries.length === 0 ? (
                <Text style={styles.emptyText}>No items added yet.</Text>
              ) : (
                groupedSelectedChildEntries.map((entry) => (
                  <View key={entry.itemId} style={styles.cartRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.cartRowTitle}>{entry.name}</Text>
                      <Text style={styles.cartRowMeta}>
                        {entry.pointsLabel}  {entry.quantity > 1 ? `x${entry.quantity}` : "action"}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeGroupedEntries(entry.itemId)} style={styles.cartRemoveButton}>
                      <Text style={styles.cartRemoveLabel}>Remove</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>

            {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}

            <View style={styles.cartActions}>
              <AppButton
                fill
                size="md"
                tone="ghost"
                label="Clear"
                onPress={() =>
                  setPendingEntries((current) => current.filter((entry) => entry.childId !== selectedChild.id))
                }
                style={styles.cartActionButton}
              />
              <AppButton
                fill
                size="md"
                tone="secondary"
                label={submittingCart ? "Submitting..." : "Submit"}
                onPress={() => void submitCart()}
                disabled={groupedSelectedChildEntries.length === 0 || submittingCart}
                style={styles.cartActionButton}
              />
            </View>
          </PaperPanel>
        </View>
      ) : null}

      <Modal
        visible={ticketToConfirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submittingTicket) {
            setTicketToConfirmId(null);
            setTicketError(null);
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <PaperPanel style={styles.confirmCard}>
            <View style={styles.confirmHeader}>
              <Text style={styles.confirmTitle}>Buy ticket?</Text>
              <Text style={styles.confirmSubtitle}>{selectedChild.name}</Text>
            </View>
            {ticketToConfirm ? (
              <View style={styles.confirmSummary}>
                <Text style={styles.confirmItemName}>{ticketToConfirm.name}</Text>
                <Text style={styles.confirmItemMeta}>
                  {formatTypedPointsLabel(ticketToConfirm.costPoints, ticketToConfirm.pointTypeName)}  {balanceLabelByPointType[ticketToConfirm.pointTypeId] ?? ""}
                </Text>
              </View>
            ) : null}
            <Text style={styles.confirmBody}>
              This will use {ticketToConfirm ? formatTypedPointsLabel(ticketToConfirm.costPoints, ticketToConfirm.pointTypeName) : ""}.
            </Text>
            {ticketError ? <Text style={styles.errorText}>{ticketError}</Text> : null}
            <View style={styles.confirmActions}>
              <AppButton
                fill
                size="md"
                tone="ghost"
                label="Cancel"
                onPress={() => {
                  setTicketToConfirmId(null);
                  setTicketError(null);
                }}
                disabled={submittingTicket}
                style={styles.confirmActionButton}
              />
              <AppButton
                fill
                size="md"
                tone="secondary"
                label={submittingTicket ? "Buying..." : "Confirm"}
                onPress={() => void confirmTicketPurchase()}
                disabled={!ticketToConfirm || submittingTicket}
                style={styles.confirmActionButton}
              />
            </View>
          </PaperPanel>
        </View>
      </Modal>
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
  errorText: {
    color: colors.danger,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  scrollContent: {
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  childRow: {
    width: "100%",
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
  topTabsScroll: {
    paddingHorizontal: parentScreenHorizontalPadding,
  },
  topTabsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  topTab: {
    minWidth: 0,
  },
  topTabActive: {
  },
  topTabLabel: {
  },
  topTabLabelActive: {
  },
  searchWrap: {
    width: "100%",
  },
  searchPanel: {
    borderRadius: 28,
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
  segmentedPager: {
    gap: spacing.lg,
  },
  pageInner: {
    paddingHorizontal: parentScreenHorizontalPadding,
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
  favoriteCardPressable: {
    borderRadius: 28,
  },
  favoriteCard: {
    width: 132,
    height: 112,
    borderRadius: 28,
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
  categoriesSection: {
    width: "100%",
    maxWidth: "100%",
    alignSelf: "stretch",
    gap: spacing.xs,
  },
  requestSection: {
    gap: spacing.sm,
    width: "100%",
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
    color: colors.ink,
    fontSize: 15,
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
    paddingRight: spacing.sm,
    paddingVertical: 9,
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
    marginLeft: 2,
  },
  addButtonIcon: {
    color: colors.ink,
    fontSize: 30,
    lineHeight: 30,
    fontWeight: "700",
    marginTop: -1,
  },
  addButtonIconCart: {
    fontSize: 20,
    lineHeight: 22,
    marginTop: 0,
  },
  requestCard: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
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
  requestActionButton: {
    flex: 1,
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
  cartSheet: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: 116,
  },
  cartCard: {
    maxHeight: 360,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: spacing.md,
    ...shadows.card,
  },
  cartHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  cartTitle: {
    color: colors.ink,
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
  },
  cartSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  cartList: {
    maxHeight: 180,
  },
  cartListContent: {
    gap: spacing.sm,
  },
  cartRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    backgroundColor: colors.paper,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  cartRowTitle: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  cartRowMeta: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  cartRemoveButton: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  cartRemoveLabel: {
    color: colors.ink,
    fontSize: typography.small.fontSize,
    fontWeight: "700",
  },
  cartActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  cartActionButton: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 15, 15, 0.3)",
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  confirmHeader: {
    gap: 4,
  },
  confirmTitle: {
    color: colors.ink,
    fontSize: typography.heading.fontSize,
    fontWeight: "700",
  },
  confirmSubtitle: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  confirmSummary: {
    borderRadius: radii.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  confirmItemName: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
    fontWeight: "700",
  },
  confirmItemMeta: {
    color: colors.inkSoft,
    fontSize: typography.small.fontSize,
    fontWeight: "600",
  },
  confirmBody: {
    color: colors.ink,
    fontSize: typography.body.fontSize,
  },
  confirmActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  confirmActionButton: {
    flex: 1,
  },
});

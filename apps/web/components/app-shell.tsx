"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SignIn, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";

import { api } from "@repo/convex";
import {
  getCharacterDefinitions,
  getExposedWorldParameters,
  getUnlockDefinitions,
} from "@repo/game-world-content";
import type { ResolvedPrivateImageMedia } from "@repo/domain";
import {
  Badge,
  Button,
  Card,
  Grid,
  Input,
  Shell,
  Stack,
  TextArea,
  TopBar,
} from "@repo/ui-web";

type Section = "dashboard" | "config" | "approvals" | "history" | "family";
type ParameterValue = string | number | boolean;

const navItems: Array<{ href: string; label: string; section: Section }> = [
  { href: "/", label: "Dashboard", section: "dashboard" },
  { href: "/config", label: "Configure", section: "config" },
  { href: "/approvals", label: "Approvals", section: "approvals" },
  { href: "/history", label: "History", section: "history" },
  { href: "/family", label: "Family", section: "family" },
];

function formatJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

function asArray<T>(value: readonly T[] | T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : [];
}

function asObject<T extends object>(value: T | null | undefined): T {
  return (value && typeof value === "object" ? value : {}) as T;
}

const exposedWorldParameters = getExposedWorldParameters();
const characterDefinitions = getCharacterDefinitions();
const characterDefinitionById = new Map(
  characterDefinitions.map((character) => [character.id, character]),
);
const characterOptions = characterDefinitions.map((character) => ({
  value: character.id,
  label: character.name,
}));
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

function describeQuestStateLabel(
  state: "queued" | "active" | "completed" | "canceled",
) {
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

function getQuestRewardLabel(unlockDefinitionId: string | null | undefined) {
  if (!unlockDefinitionId) {
    return null;
  }
  return unlockNameById.get(unlockDefinitionId) ?? unlockDefinitionId;
}

function SectionNav({ section }: { section: Section }) {
  return (
    <nav
      style={{
        display: "flex",
        gap: 10,
        flexWrap: "wrap",
        marginBottom: 24,
      }}
    >
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          style={{
            padding: "10px 14px",
            borderRadius: 999,
            textDecoration: "none",
            color: "var(--color-ink)",
            background: item.section === section ? "var(--color-sun)" : "var(--color-paper-strong)",
            border: "1px solid var(--color-line)",
            fontWeight: 700,
          }}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function BootstrapFamilyCard() {
  const bootstrapFamily = useMutation(api.families.bootstrapFamily);
  const [familyName, setFamilyName] = useState("Moon House");
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [pin, setPin] = useState("1234");
  const [ownerName, setOwnerName] = useState("Parent");
  const [children, setChildren] = useState("Luna");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Card title="Start a family" subtitle="One quick setup gets the real backend ready.">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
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
          } catch (submissionError) {
            setError(submissionError instanceof Error ? submissionError.message : "Setup failed.");
          } finally {
            setPending(false);
          }
        }}
        style={{ display: "grid", gap: 12 }}
      >
        <Input value={familyName} onChange={(event) => setFamilyName(event.target.value)} placeholder="Family name" />
        <Input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} placeholder="Your name" />
        <Input value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Timezone" />
        <Input value={pin} onChange={(event) => setPin(event.target.value)} placeholder="Parent PIN" />
        <Input
          value={children}
          onChange={(event) => setChildren(event.target.value)}
          placeholder="Children, comma separated"
        />
        {error ? <Badge tone="danger">{error}</Badge> : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Create family"}
        </Button>
      </form>
    </Card>
  );
}

function DashboardSection({ familyId }: { familyId: string }) {
  const dashboard = useQuery(api.dashboard.parentDashboard, { familyId });
  const quickAdd = useMutation(api.events.logAction);
  const logNote = useMutation(api.events.logParentNote);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>([]);
  const [noteText, setNoteText] = useState("");
  const [shoutOut, setShoutOut] = useState("");
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  if (!dashboard) {
    return <Card title="Loading" subtitle="Pulling the family dashboard..." />;
  }

  const children = asArray(dashboard.children);
  const actions = asArray(dashboard.actions);
  const activeQuests = asArray(dashboard.activeQuests);
  const plannedQuests = asArray(dashboard.plannedQuests);
  const completedQuests = asArray(dashboard.completedQuests);
  const canceledQuests = asArray(dashboard.canceledQuests);
  const balancesByChild = asObject<Record<string, Record<string, number>>>(
    dashboard.balancesByChild,
  );
  const actionAvailabilityByChild = asObject<
    Record<string, Record<string, { allowed?: boolean }>>
  >(dashboard.actionAvailabilityByChild);

  const childIds = selectedChildIds.length > 0 ? selectedChildIds : children.map((child) => child.id);
  const describeQuestOwner = (
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
  ) =>
    ownerScopeType === "family_shared"
      ? "Family"
      : (children.find((child) => child.id === ownerScopeId)?.name ??
        "Child");
  const questLaneCards = [
    {
      key: `family_shared:${dashboard.family.id}`,
      label: "Family",
      activeCount: activeQuests.filter(
        (quest) =>
          quest.ownerScopeType === "family_shared" &&
          quest.ownerScopeId === dashboard.family.id,
      ).length,
      queuedCount: plannedQuests.filter(
        (quest) =>
          quest.ownerScopeType === "family_shared" &&
          quest.ownerScopeId === dashboard.family.id,
      ).length,
    },
    ...children.map((child) => ({
      key: `child:${child.id}`,
      label: `${child.avatarEmoji} ${child.name}`,
      activeCount: activeQuests.filter(
        (quest) =>
          quest.ownerScopeType === "child" && quest.ownerScopeId === child.id,
      ).length,
      queuedCount: plannedQuests.filter(
        (quest) =>
          quest.ownerScopeType === "child" && quest.ownerScopeId === child.id,
      ).length,
    })),
  ];
  const questSections = [
    {
      key: "active",
      title: "Active now",
      emptyLabel: "No quests are active right now.",
      quests: activeQuests.map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}`,
        questName: quest.questName,
        ownerLabel: describeQuestOwner(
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
      emptyLabel: "No quests are waiting.",
      quests: plannedQuests.map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-queued`,
        questName: quest.questName,
        ownerLabel: describeQuestOwner(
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
      emptyLabel: "No finished quests yet.",
      quests: completedQuests.slice(0, 6).map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-completed`,
        questName: quest.questName,
        ownerLabel: describeQuestOwner(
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
      quests: canceledQuests.slice(0, 4).map((quest) => ({
        key: `${quest.ownerScopeType}-${quest.ownerScopeId}-${quest.questId}-canceled`,
        questName: quest.questName,
        ownerLabel: describeQuestOwner(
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
    <Stack>
      <Grid>
        <Card title="Children" subtitle="Pick one, many, or everyone.">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <Button tone="ghost" onClick={() => setSelectedChildIds(children.map((child) => child.id))}>
              All
            </Button>
            {children.map((child) => {
              const active = selectedChildIds.includes(child.id);
              return (
                <button
                  key={child.id}
                  onClick={() =>
                    setSelectedChildIds((current) =>
                      active ? current.filter((item) => item !== child.id) : [...current, child.id],
                    )
                  }
                  style={{
                    borderRadius: 999,
                    padding: "10px 14px",
                    border: "1px solid var(--color-line)",
                    background: active ? "var(--color-sky)" : "var(--color-paper-strong)",
                    color: "var(--color-ink)",
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                >
                  {child.avatarEmoji} {child.name}
                </button>
              );
            })}
          </div>
        </Card>
        <Card title="Shout-out" subtitle="Feeds the character.">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              await logNote({ familyId, childIds, noteText: shoutOut });
              setShoutOut("");
            }}
            style={{ display: "grid", gap: 12 }}
          >
            <TextArea value={shoutOut} onChange={(event) => setShoutOut(event.target.value)} placeholder="Short note" />
            <Button type="submit" tone="secondary">
              Save note
            </Button>
          </form>
        </Card>
      </Grid>

      <Card title="Quick add" subtitle="Tap an action. Optional note goes with it.">
        <div style={{ display: "grid", gap: 12, marginBottom: 16 }}>
          <TextArea value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Optional note" />
        </div>
        <Grid minWidth={220}>
          {actions
            .filter((action) => action.status === "active")
            .map((action) => {
              const limitedChild = childIds.find(
                (childId) => !actionAvailabilityByChild[childId]?.[action.id]?.allowed,
              );
              return (
                <Card key={action.id} tone={limitedChild ? "sand" : "paper"}>
                  <Stack>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong>{action.name}</strong>
                      <Badge tone="sky">+{action.pointsAwarded}</Badge>
                    </div>
                    <Button
                      disabled={Boolean(limitedChild) || busyActionId === action.id}
                      onClick={async () => {
                        setBusyActionId(action.id);
                        await quickAdd({
                          familyId,
                          childIds,
                          actionDefinitionId: action.id,
                          noteText: noteText.trim() || undefined,
                          idempotencyKey: `${Date.now()}-${action.id}`,
                        });
                        setBusyActionId(null);
                        setNoteText("");
                      }}
                    >
                      {limitedChild ? "Rate limited" : busyActionId === action.id ? "Saving..." : "Log action"}
                    </Button>
                  </Stack>
                </Card>
              );
            })}
        </Grid>
      </Card>

      <Grid>
        <Card title="Balances">
          <Stack>
            {children.map((child) => (
              <div key={child.id} style={{ display: "flex", justifyContent: "space-between" }}>
                <strong>{child.name}</strong>
                <span>
                  {Object.values(balancesByChild[child.id] ?? {}).reduce((sum, value) => sum + value, 0)} pts
                </span>
              </div>
            ))}
          </Stack>
        </Card>
        <Card
          title="Quest board"
          subtitle="Rewards are paired when a quest enters the queue."
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
              gap: 10,
              marginBottom: 16,
            }}
          >
            {questLaneCards.map((lane) => (
              <div
                key={lane.key}
                style={{
                  borderRadius: 18,
                  border: "1px solid var(--color-line)",
                  background: "var(--color-paper-strong)",
                  padding: 14,
                  display: "grid",
                  gap: 4,
                }}
              >
                <span style={{ color: "var(--color-ink-soft)", fontSize: 12, fontWeight: 700 }}>
                  {lane.label}
                </span>
                <strong style={{ fontSize: 28, lineHeight: 1 }}>{lane.activeCount}/{dashboard.activeQuestLimitPerOwner}</strong>
                <span style={{ color: "var(--color-ink-soft)", fontSize: 12 }}>
                  {lane.queuedCount > 0 ? `${lane.queuedCount} waiting` : "Queue clear"}
                </span>
              </div>
            ))}
          </div>
          <Stack>
            {questSections.map((section) => (
              <div key={section.key} style={{ display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 13, letterSpacing: 0.4, textTransform: "uppercase", color: "var(--color-ink-soft)" }}>
                  {section.title}
                </strong>
                {section.quests.length ? (
                  section.quests.map((quest) => (
                    <div
                      key={quest.key}
                      style={{
                        borderRadius: 18,
                        border: "1px solid var(--color-line)",
                        background: "var(--color-paper-strong)",
                        padding: 14,
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <Badge tone="sky">{quest.ownerLabel}</Badge>
                        <Badge tone="sand">{quest.stateLabel}</Badge>
                      </div>
                      <strong>{quest.questName}</strong>
                      <span style={{ color: "var(--color-ink-soft)" }}>{quest.progressLabel}</span>
                      {quest.rewardLabel ? (
                        <span style={{ color: "var(--color-ink-soft)" }}>
                          Reward: {quest.rewardLabel}
                        </span>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <span style={{ color: "var(--color-ink-soft)" }}>{section.emptyLabel}</span>
                )}
              </div>
            ))}
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

function ApprovalsSection({ familyId }: { familyId: string }) {
  const approvals = useQuery(api.dashboard.pendingApprovals, { familyId });
  const approveAction = useMutation(api.events.approveActionRequest);
  const rejectAction = useMutation(api.events.rejectActionRequest);
  const approveTicket = useMutation(api.events.approveTicketRequest);
  const rejectTicket = useMutation(api.events.rejectTicketRequest);

  if (!approvals) {
    return <Card title="Loading" subtitle="Pulling pending approvals..." />;
  }

  const pendingActionRequests = asArray(approvals.pendingActionRequests);
  const pendingTicketRequests = asArray(approvals.pendingTicketRequests);

  return (
    <Grid>
      <Card title="Action requests">
        <Stack>
          {pendingActionRequests.length === 0 ? <Badge tone="grass">No pending actions</Badge> : null}
          {pendingActionRequests.map((request) => (
            <Card key={request.requestId} tone="sky">
              <Stack>
                <strong>{request.actionName}</strong>
                <span style={{ color: "var(--color-ink-soft)" }}>{request.noteText || "No note"}</span>
                <div style={{ display: "flex", gap: 10 }}>
                  <Button onClick={() => approveAction({ familyId, requestEventId: request.requestId })}>Approve</Button>
                  <Button
                    tone="ghost"
                    onClick={() => rejectAction({ familyId, requestEventId: request.requestId, reason: "Not this time" })}
                  >
                    Reject
                  </Button>
                </div>
              </Stack>
            </Card>
          ))}
        </Stack>
      </Card>
      <Card title="Ticket requests">
        <Stack>
          {pendingTicketRequests.length === 0 ? <Badge tone="grass">No pending tickets</Badge> : null}
          {pendingTicketRequests.map((request) => (
            <Card key={request.requestId} tone="sand">
              <Stack>
                <strong>{request.ticketName}</strong>
                <span style={{ color: "var(--color-ink-soft)" }}>{request.costPoints} points</span>
                <div style={{ display: "flex", gap: 10 }}>
                  <Button onClick={() => approveTicket({ familyId, requestEventId: request.requestId })}>Approve</Button>
                  <Button
                    tone="ghost"
                    onClick={() => rejectTicket({ familyId, requestEventId: request.requestId, reason: "Try later" })}
                  >
                    Reject
                  </Button>
                </div>
              </Stack>
            </Card>
          ))}
        </Stack>
      </Card>
    </Grid>
  );
}

function HistorySection({ familyId }: { familyId: string }) {
  const history = useQuery(api.dashboard.history, { familyId });
  const voidAction = useMutation(api.events.voidAction);

  if (!history) {
    return <Card title="Loading" subtitle="Collecting history..." />;
  }

  const historyEntries = asArray(history);

  return (
    <Card title="Recent history" subtitle="Append-only events with correction flow.">
      <Stack>
        {historyEntries.map((entry) => (
          <div
            key={entry.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 16,
              alignItems: "center",
              paddingBottom: 12,
              borderBottom: "1px solid var(--color-line)",
            }}
          >
            <div>
              <strong>{entry.title}</strong>
              <div style={{ color: "var(--color-ink-soft)" }}>{entry.subtitle}</div>
            </div>
            {entry.kind === "action" ? (
              <Button tone="ghost" onClick={() => voidAction({ familyId, eventId: entry.id, reason: "Parent correction" })}>
                Void
              </Button>
            ) : (
              <Badge tone="sky">{entry.kind}</Badge>
            )}
          </div>
        ))}
      </Stack>
    </Card>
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
    return <Card title="Loading" subtitle="Pulling family details..." />;
  }

  const memberships = asArray(family.memberships);
  const children = asArray(family.children);

  return (
    <Grid>
      <Card title="Parents">
        <Stack>
          {memberships.map((member) => (
            <div key={member.id} style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{member.displayName}</strong>
              <Badge tone="sky">{member.role}</Badge>
            </div>
          ))}
        </Stack>
      </Card>
      <Card title="Children">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            await addChild({ familyId, name: childName });
            setChildName("");
          }}
          style={{ display: "grid", gap: 12, marginBottom: 16 }}
        >
          <Input value={childName} onChange={(event) => setChildName(event.target.value)} placeholder="Child name" />
          <Button type="submit">Add child</Button>
        </form>
        <Stack>
          {children.map((child) => (
            <div key={child.id}>
              {child.avatarEmoji} {child.name}
            </div>
          ))}
        </Stack>
      </Card>
      <Card title="Invite parent">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await createInvite({ familyId, email: inviteEmail || undefined });
            setLatestInvite(result.inviteCode);
            setInviteEmail("");
          }}
          style={{ display: "grid", gap: 12 }}
        >
          <Input value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="Email (optional)" />
          <Button type="submit" tone="secondary">
            Create invite
          </Button>
          {latestInvite ? <Badge tone="grass">Code: {latestInvite}</Badge> : null}
        </form>
      </Card>
    </Grid>
  );
}

function ConfigSection({ familyId }: { familyId: string }) {
  const data = useQuery(api.config.editorState, { familyId });
  const publishDraft = useMutation(api.config.publishDraft);
  const upsertPointType = useMutation(api.config.upsertPointType);
  const upsertCategory = useMutation(api.config.upsertCategory);
  const upsertAction = useMutation(api.config.upsertActionDefinition);
  const upsertTicket = useMutation(api.config.upsertTicketDefinition);
  const upsertQuest = useMutation(api.config.upsertQuest);
  const cancelQuest = useMutation(api.config.cancelQuest);
  const saveAiProfile = useMutation(api.config.saveAiProfile);
  const setChildCharacter = useMutation(api.families.setChildCharacter);
  const setWorldParameterValue = useMutation(api.config.setWorldParameterValue);
  const clearWorldParameterValue = useMutation(api.config.clearWorldParameterValue);
  const archiveEntity = useMutation(api.config.archiveConfigEntity);
  const generateImageUploadUrl = useMutation(api.media.generateImageUploadUrl);
  const finalizeImageUpload = useMutation(api.media.finalizeImageUpload);
  const familyMedia = useQuery(api.media.listFamilyMedia, { familyId }) ?? [];
  const [pointName, setPointName] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [actionName, setActionName] = useState("");
  const [ticketName, setTicketName] = useState("");
  const [questName, setQuestName] = useState("");
  const [actionPoints, setActionPoints] = useState("10");
  const [ticketCost, setTicketCost] = useState("50");
  const [questTarget, setQuestTarget] = useState("5");
  const [questScopeType, setQuestScopeType] = useState<"child" | "family_shared">("child");
  const [questOwnerId, setQuestOwnerId] = useState("");
  const [aiTone, setAiTone] = useState("funny, calm");
  const [childCharacterDrafts, setChildCharacterDrafts] = useState<Record<string, string>>({});
  const [childCharacterNameDrafts, setChildCharacterNameDrafts] = useState<Record<string, string>>({});
  const [aiProfilePending, setAiProfilePending] = useState(false);
  const [aiProfileError, setAiProfileError] = useState<string | null>(null);
  const [worldParameterDrafts, setWorldParameterDrafts] = useState<Record<string, ParameterValue>>({});
  const [savingWorldParameterKey, setSavingWorldParameterKey] = useState<string | null>(null);
  const [uploadingWorldParameterKey, setUploadingWorldParameterKey] = useState<string | null>(null);
  const [worldParameterError, setWorldParameterError] = useState<string | null>(null);
  const editable = data?.editable;
  const editableChildren = asArray(editable?.children);
  const savedAiTone = Array.isArray(editable?.aiProfile?.tonePrefs)
    ? editable.aiProfile.tonePrefs.join(", ")
    : "";
  const childCharacterSignature = JSON.stringify(
    editableChildren.map((child) => ({
      id: child.id,
      selectedCharacterId: child.selectedCharacterId,
      characterDisplayName: child.characterDisplayName,
    })),
  );

  useEffect(() => {
    setAiTone(savedAiTone);
  }, [savedAiTone]);

  useEffect(() => {
    if (!questOwnerId && editableChildren[0]?.id) {
      setQuestOwnerId(editableChildren[0].id);
    }
  }, [editableChildren, questOwnerId]);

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

  if (!data || !editable) {
    return <Card title="Loading" subtitle="Pulling config panels..." />;
  }
  const loadedEditable = editable;
  const pointTypes = asArray(loadedEditable.pointTypes);
  const categories = asArray(loadedEditable.categories);
  const actionDefinitions = asArray(loadedEditable.actionDefinitions);
  const ticketDefinitions = asArray(loadedEditable.ticketDefinitions);
  const quests = asArray(loadedEditable.quests);
  const loadedChildren = asArray(loadedEditable.children);
  const worldParameterValues = asArray(loadedEditable.worldParameterValues);

  const firstPointType = pointTypes.find((item) => item.status === "active");
  const firstActionCategory = categories.find((item) => item.panelType === "actions" && item.status === "active");
  const firstTicketCategory = categories.find((item) => item.panelType === "tickets" && item.status === "active");
  const defaultQuestOwnerId = loadedChildren[0]?.id ?? null;
  const sortedQuests = [...quests].sort((left, right) => {
    if (left.ownerScopeType !== right.ownerScopeType) {
      return left.ownerScopeType.localeCompare(right.ownerScopeType);
    }
    if (left.ownerScopeId !== right.ownerScopeId) {
      return left.ownerScopeId.localeCompare(right.ownerScopeId);
    }
    if (left.state !== right.state) {
      return left.state.localeCompare(right.state);
    }
    if (left.position !== right.position) {
      return left.position - right.position;
    }
    return left.id.localeCompare(right.id);
  });
  const questSections = [
    {
      key: "active",
      title: "Active now",
      quests: sortedQuests.filter((quest) => quest.state === "active"),
    },
    {
      key: "queued",
      title: "Queued",
      quests: sortedQuests.filter((quest) => quest.state === "queued"),
    },
    {
      key: "completed",
      title: "Completed",
      quests: sortedQuests.filter((quest) => quest.state === "completed"),
    },
    {
      key: "canceled",
      title: "Canceled",
      quests: sortedQuests.filter((quest) => quest.state === "canceled"),
    },
  ];
  const sharedWorldParameters = exposedWorldParameters.filter(
    (parameter) => parameter.ownerScopeType === "family_shared",
  );
  const childWorldParameters = exposedWorldParameters.filter(
    (parameter) => parameter.ownerScopeType === "child",
  );

  function describeQuestOwner(
    ownerScopeType: "child" | "family_shared",
    ownerScopeId: string,
  ) {
    if (ownerScopeType === "family_shared") {
      return "Family";
    }
    return (
      loadedChildren.find((child) => child.id === ownerScopeId)?.name ??
      "Child"
    );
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

      const changedChildren = loadedChildren.filter((child) => {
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
    return worldParameterValues.find(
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
    fileList: FileList | null,
  ) {
    const file = fileList?.[0] ?? null;
    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      setWorldParameterError("Choose an image file.");
      return;
    }

    const fieldKey = getWorldParameterFieldKey(
      ownerScopeType,
      ownerScopeId,
      parameterKey,
    );
    setUploadingWorldParameterKey(fieldKey);
    setWorldParameterError(null);
    try {
      const { uploadUrl } = await generateImageUploadUrl({
        familyId,
        ownerScopeType,
        ownerScopeId,
      });
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": file.type,
        },
        body: file,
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
        filename: file.name,
        contentType: file.type,
        sizeBytes: file.size,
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
      <div
        key={fieldKey}
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 18,
          border: "1px solid var(--color-line)",
          background: "var(--color-paper-strong)",
        }}
      >
        <div style={{ display: "grid", gap: 4 }}>
          <strong>{parameter.label}</strong>
          <span style={{ color: "var(--color-ink-soft)", fontSize: 14 }}>
            {parameter.valueType === "image"
              ? "Private uploaded image"
              : parameter.valueType === "enum"
                ? "Runtime option"
                : parameter.valueType === "toggle"
                  ? "Runtime toggle"
                  : parameter.valueType === "number"
                    ? "Runtime number"
                    : "Runtime text"}
          </span>
        </div>
        {parameter.valueType === "toggle" ? (
          <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input
              type="checkbox"
              checked={Boolean(value)}
              onChange={(event) =>
                updateWorldParameterDraft(
                  ownerScopeType,
                  ownerScopeId,
                  parameter.key,
                  event.target.checked,
                )
              }
            />
            <span>{Boolean(value) ? "On" : "Off"}</span>
          </label>
        ) : parameter.valueType === "enum" ? (
          <select
            value={String(value)}
            onChange={(event) =>
              updateWorldParameterDraft(
                ownerScopeType,
                ownerScopeId,
                parameter.key,
                event.target.value,
              )
            }
            style={{
              borderRadius: 12,
              border: "1px solid var(--color-line)",
              padding: "12px 14px",
              background: "var(--color-paper)",
              color: "var(--color-ink)",
            }}
          >
            {parameter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : parameter.valueType === "image" ? (
          <div style={{ display: "grid", gap: 10 }}>
            {selectedMedia?.url ? (
              <div style={{ display: "grid", gap: 8 }}>
                <img
                  alt={selectedMedia.filename}
                  src={selectedMedia.url}
                  style={{
                    width: 120,
                    height: 120,
                    objectFit: "cover",
                    borderRadius: 16,
                    border: "1px solid var(--color-line)",
                  }}
                />
                <span style={{ color: "var(--color-ink-soft)", fontSize: 13 }}>
                  {imageLabelForMedia(selectedMedia)}
                </span>
              </div>
            ) : isUsingDefaultAsset ? (
              <span style={{ color: "var(--color-ink-soft)", fontSize: 13 }}>
                Using prefab default asset: {String(value)}
              </span>
            ) : null}
            <input
              accept="image/*"
              disabled={uploading}
              onChange={(event) => {
                void uploadWorldParameterImage(
                  ownerScopeType,
                  ownerScopeId,
                  parameter.key,
                  event.currentTarget.files,
                );
                event.currentTarget.value = "";
              }}
              type="file"
            />
            <select
              value={selectedMedia?.id ?? ""}
              onChange={(event) => {
                if (!event.target.value) {
                  return;
                }
                updateWorldParameterDraft(
                  ownerScopeType,
                  ownerScopeId,
                  parameter.key,
                  event.target.value,
                );
              }}
              style={{
                borderRadius: 12,
                border: "1px solid var(--color-line)",
                padding: "12px 14px",
                background: "var(--color-paper)",
                color: "var(--color-ink)",
              }}
            >
              <option value="">Select an uploaded image</option>
              {ownerMedia.map((media) => (
                <option key={media.id} value={media.id}>
                  {imageLabelForMedia(media)}
                </option>
              ))}
            </select>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {savedValue !== undefined ? (
                <Button
                  disabled={saving}
                  tone="ghost"
                  onClick={() =>
                    void clearParameterValue(
                      ownerScopeType,
                      ownerScopeId,
                      parameter.key,
                    )
                  }
                >
                  Use default
                </Button>
              ) : null}
              {uploading ? (
                <span style={{ color: "var(--color-ink-soft)", fontSize: 13 }}>
                  Uploading image...
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          <Input
            value={String(value)}
            onChange={(event) =>
              updateWorldParameterDraft(
                ownerScopeType,
                ownerScopeId,
                parameter.key,
                parameter.valueType === "number"
                  ? Number(event.target.value || 0)
                  : event.target.value,
                )
            }
            placeholder={parameter.label}
          />
        )}
        <Button
          onClick={() => void saveParameterValue(ownerScopeType, ownerScopeId, parameter)}
          disabled={saving || uploading}
        >
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>
    );
  }

  return (
    <Stack>
      <TopBar
        title="Configure"
        subtitle="Draft first. Publish when ready."
        actions={<Button onClick={() => publishDraft({ familyId })}>Publish draft</Button>}
      />
      <Grid>
        <Card title="Points">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              await upsertPointType({ familyId, name: pointName, icon: "star" });
              setPointName("");
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <Input value={pointName} onChange={(event) => setPointName(event.target.value)} placeholder="Point type" />
            <Button type="submit">Add point type</Button>
          </form>
          <Stack>
            {pointTypes.map((pointType) => (
              <div key={pointType.id} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{pointType.name}</span>
                <Button tone="ghost" onClick={() => archiveEntity({ familyId, entityType: "pointTypes", id: pointType.id })}>
                  Archive
                </Button>
              </div>
            ))}
          </Stack>
        </Card>
        <Card title="Categories">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              await upsertCategory({ familyId, panelType: "actions", name: categoryName, sortOrder: categories.length });
              setCategoryName("");
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <Input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Action category" />
            <Button type="submit">Add category</Button>
          </form>
          <Stack>
            {categories.map((category) => (
              <div key={category.id} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{category.name}</span>
                <Badge tone={category.panelType === "actions" ? "sky" : "sand"}>{category.panelType}</Badge>
              </div>
            ))}
          </Stack>
        </Card>
      </Grid>
      <Grid>
        <Card title="Actions">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (!firstPointType) {
                return;
              }
              await upsertAction({
                familyId,
                name: actionName,
                pointTypeId: firstPointType.id,
                pointsAwarded: Number(actionPoints),
                categoryId: firstActionCategory?.id,
                rateLimitPolicyJson: formatJson({ type: "none" }),
                sortOrder: actionDefinitions.length,
              });
              setActionName("");
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <Input value={actionName} onChange={(event) => setActionName(event.target.value)} placeholder="Action name" />
            <Input value={actionPoints} onChange={(event) => setActionPoints(event.target.value)} placeholder="Points" />
            <Button type="submit">Add action</Button>
          </form>
          <Stack>
            {actionDefinitions.map((action) => (
              <div key={action.id} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{action.name}</span>
                <Button tone="ghost" onClick={() => archiveEntity({ familyId, entityType: "actionDefinitions", id: action.id })}>
                  Archive
                </Button>
              </div>
            ))}
          </Stack>
        </Card>
        <Card title="Tickets">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (!firstPointType) {
                return;
              }
              await upsertTicket({
                familyId,
                name: ticketName,
                pointTypeId: firstPointType.id,
                costPoints: Number(ticketCost),
                categoryId: firstTicketCategory?.id,
                rateLimitPolicyJson: formatJson({ type: "once_per_day" }),
                sortOrder: ticketDefinitions.length,
              });
              setTicketName("");
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <Input value={ticketName} onChange={(event) => setTicketName(event.target.value)} placeholder="Ticket name" />
            <Input value={ticketCost} onChange={(event) => setTicketCost(event.target.value)} placeholder="Cost" />
            <Button type="submit">Add ticket</Button>
          </form>
          <Stack>
            {ticketDefinitions.map((ticket) => (
              <div key={ticket.id} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{ticket.name}</span>
                <Button tone="ghost" onClick={() => archiveEntity({ familyId, entityType: "ticketDefinitions", id: ticket.id })}>
                  Archive
                </Button>
              </div>
            ))}
          </Stack>
        </Card>
      </Grid>
      <Grid>
        <Card title="Quests">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const action = actionDefinitions.find((item) => item.status === "active");
              if (
                !action ||
                (questScopeType === "child" &&
                  !(questOwnerId || defaultQuestOwnerId))
              ) {
                return;
              }
              await upsertQuest({
                familyId,
                name: questName,
                ownerScopeType: questScopeType,
                ownerScopeId:
                  questScopeType === "child"
                    ? (questOwnerId || defaultQuestOwnerId)!
                    : undefined,
                templateType: "action_count",
                templateParamsJson: formatJson({
                  actionDefinitionId: action.id,
                  pointTypeId: null,
                  targetCount: Number(questTarget),
                  durationDays: null,
                  startAt: null,
                  endAt: null,
                  retroactive: false,
                }),
                sourceType: "parent_created",
              });
              setQuestName("");
              setQuestTarget("5");
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <Input value={questName} onChange={(event) => setQuestName(event.target.value)} placeholder="Quest name" />
            <Input value={questTarget} onChange={(event) => setQuestTarget(event.target.value)} placeholder="Target count" />
            <select
              value={questScopeType}
              onChange={(event) =>
                setQuestScopeType(
                  event.target.value as "child" | "family_shared",
                )
              }
              style={{
                borderRadius: 16,
                border: "1px solid var(--color-line)",
                background: "var(--color-paper-strong)",
                padding: "12px 14px",
                color: "var(--color-ink)",
                font: "inherit",
              }}
            >
              <option value="child">Child quest</option>
              <option value="family_shared">Family quest</option>
            </select>
            {questScopeType === "child" ? (
              <select
                value={questOwnerId || defaultQuestOwnerId || ""}
                onChange={(event) => setQuestOwnerId(event.target.value)}
                style={{
                  borderRadius: 16,
                  border: "1px solid var(--color-line)",
                  background: "var(--color-paper-strong)",
                padding: "12px 14px",
                color: "var(--color-ink)",
                font: "inherit",
              }}
            >
                {loadedChildren.map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name}
                  </option>
                ))}
              </select>
            ) : null}
            <Button type="submit">Add quest</Button>
          </form>
          <Stack>
            {questSections.map((section) => (
              <div key={section.key} style={{ display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 13, letterSpacing: 0.4, textTransform: "uppercase", color: "var(--color-ink-soft)" }}>
                  {section.title}
                </strong>
                {section.quests.length ? (
                  section.quests.map((quest) => (
                    <div
                      key={quest.id}
                      style={{
                        display: "grid",
                        gap: 8,
                        borderRadius: 18,
                        border: "1px solid var(--color-line)",
                        background: "var(--color-paper-strong)",
                        padding: 14,
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <Badge tone="sky">
                          {describeQuestOwner(
                            quest.ownerScopeType,
                            quest.ownerScopeId,
                          )}
                        </Badge>
                        <Badge tone="sand">
                          {describeQuestStateLabel(quest.state)}
                        </Badge>
                      </div>
                      <strong>{quest.name}</strong>
                      <span style={{ color: "var(--color-ink-soft)" }}>
                        Reward:{" "}
                        {getQuestRewardLabel(
                          quest.assignedUnlockDefinitionId,
                        ) ?? "Unknown"}
                      </span>
                      <span style={{ color: "var(--color-ink-soft)" }}>
                        Queue position: {quest.position + 1}
                      </span>
                      {quest.state === "active" || quest.state === "queued" ? (
                        <div>
                          <Button
                            tone="ghost"
                            onClick={() =>
                              cancelQuest({ familyId, questId: quest.id })
                            }
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <span style={{ color: "var(--color-ink-soft)" }}>
                    No quests in this state.
                  </span>
                )}
              </div>
            ))}
          </Stack>
        </Card>
        <Card title="AI">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              await handleSaveAiProfile();
            }}
            style={{ display: "grid", gap: 10 }}
          >
            <TextArea value={aiTone} onChange={(event) => setAiTone(event.target.value)} placeholder="Tone hints" />
            {characterOptions.length > 0 ? (
              <div style={{ display: "grid", gap: 12 }}>
                {loadedChildren.map((child) => {
                  const selectedCharacterId =
                    childCharacterDrafts[child.id] ?? child.selectedCharacterId;
                  const characterDisplayName =
                    childCharacterNameDrafts[child.id] ??
                    child.characterDisplayName;
                  const selectedCharacter =
                    characterDefinitionById.get(selectedCharacterId) ?? null;

                  return (
                    <label
                      key={child.id}
                      style={{
                        display: "grid",
                        gap: 6,
                        padding: 12,
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--color-line)",
                        background: "var(--color-paper-strong)",
                      }}
                    >
                      <strong>
                        {child.avatarEmoji} {child.name}
                      </strong>
                      <span style={{ color: "var(--color-ink-soft)", fontSize: 14 }}>
                        {selectedCharacter?.description ?? "Pick the guide for the child app."}
                      </span>
                      <select
                        value={selectedCharacterId}
                        onChange={(event) =>
                          setChildCharacterDrafts((current) => ({
                            ...current,
                            [child.id]: event.target.value,
                          }))
                        }
                        style={{
                          width: "100%",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--color-line)",
                          padding: "12px 14px",
                          fontSize: 14,
                          color: "var(--color-ink)",
                          background: "var(--color-paper-strong)",
                        }}
                        >
                          {characterOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                      </select>
                      <input
                        value={characterDisplayName}
                        onChange={(event) =>
                          setChildCharacterNameDrafts((current) => ({
                            ...current,
                            [child.id]: event.target.value,
                          }))
                        }
                        placeholder="Character name"
                        style={{
                          width: "100%",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--color-line)",
                          padding: "12px 14px",
                          fontSize: 14,
                          color: "var(--color-ink)",
                          background: "var(--color-paper-strong)",
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            ) : (
              <Badge tone="sand">No character options are available yet.</Badge>
            )}
            {aiProfileError ? <Badge tone="danger">{aiProfileError}</Badge> : null}
            <Button type="submit" disabled={aiProfilePending}>
              {aiProfilePending ? "Saving..." : "Save AI profile"}
            </Button>
          </form>
        </Card>
        <Card title="World Parameters" subtitle="Live values resolve at runtime in the child app.">
          <Stack>
            {worldParameterError ? <Badge tone="danger">{worldParameterError}</Badge> : null}
            {sharedWorldParameters.length > 0 ? (
              <div style={{ display: "grid", gap: 10 }}>
                <strong>Family shared</strong>
                {sharedWorldParameters.map((parameter) =>
                  renderWorldParameterField("family_shared", familyId, parameter),
                )}
              </div>
            ) : null}
            {childWorldParameters.length > 0
              ? loadedChildren.map((child) => (
                  <div
                    key={child.id}
                    style={{
                      display: "grid",
                      gap: 10,
                      paddingTop: 10,
                      borderTop: "1px solid var(--color-line)",
                    }}
                  >
                    <strong>{child.name}</strong>
                    {childWorldParameters.map((parameter) =>
                      renderWorldParameterField("child", child.id, parameter),
                    )}
                  </div>
                ))
              : null}
            {sharedWorldParameters.length === 0 && childWorldParameters.length === 0 ? (
              <span style={{ color: "var(--color-ink-soft)" }}>
                No parent-facing world parameters are authored yet.
              </span>
            ) : null}
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export function AppShell({ section }: { section: Section }) {
  const viewer = useQuery(api.families.viewerState, {});

  return (
    <Shell>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 20px 80px" }}>
        <TopBar
          title="Parent dashboard"
          subtitle="Quick add first. Deeper setup stays tucked behind configure."
          actions={
            <SignedIn>
              <UserButton />
            </SignedIn>
          }
        />
        <SectionNav section={section} />
        <SignedOut>
          <Card title="Sign in" subtitle="Use the real parent account once Clerk is configured.">
            <SignIn />
          </Card>
        </SignedOut>
        <SignedIn>
          {!viewer ? (
            <Card title="Loading" subtitle="Checking family access..." />
          ) : !viewer.membership ? (
            <BootstrapFamilyCard />
          ) : (
            (() => {
              const familyId = viewer.membership.familyId;
              switch (section) {
                case "dashboard":
                  return <DashboardSection familyId={familyId} />;
                case "config":
                  return <ConfigSection familyId={familyId} />;
                case "approvals":
                  return <ApprovalsSection familyId={familyId} />;
                case "history":
                  return <HistorySection familyId={familyId} />;
                case "family":
                  return <FamilySection familyId={familyId} />;
              }
            })()
          )}
        </SignedIn>
      </div>
    </Shell>
  );
}

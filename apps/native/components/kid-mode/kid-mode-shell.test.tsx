// @vitest-environment jsdom

import React, { type ReactNode } from "react";
import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseQuery, mockGenerateAiBeatLine, mockMutation } = vi.hoisted(
  () => ({
    mockUseQuery: vi.fn(),
    mockGenerateAiBeatLine: vi.fn(),
    mockMutation: vi.fn(),
  }),
);

vi.mock("react-native", async () => {
  // @ts-expect-error react-native-web is only used as a runtime mock in tests.
  const reactNativeWeb = await import("react-native-web");
  return {
    ...reactNativeWeb,
    Image: {
      ...reactNativeWeb.Image,
      resolveAssetSource: () => ({
        width: 303,
        height: 419,
      }),
    },
  };
});
vi.mock("expo-status-bar", () => ({
  StatusBar: () => null,
}));
vi.mock("react-native-svg", () => ({}));
vi.mock("phosphor-react-native", () => ({
  MapPin: () => null,
  Star: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: ReactNode }) => <>{children}</>,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("convex/react", () => ({
  useAction: () => mockGenerateAiBeatLine,
  useMutation: () => mockMutation,
  useQuery: mockUseQuery,
}));
vi.mock("@repo/convex", () => ({
  api: {
    characterNode: { generateAiBeatLine: "generateAiBeatLine" },
    kid: { kidHome: "kidHome", saveWorldState: "saveWorldState" },
    media: { getMediaUrlMap: "getMediaUrlMap" },
    events: {
      requestTicketPurchase: "requestTicketPurchase",
      submitChildActionRequest: "submitChildActionRequest",
    },
    families: { verifyParentPin: "verifyParentPin" },
  },
}));
vi.mock("@repo/game-world-renderer-react", () => ({
  GameWorldRenderer: ({ ambientLines = [] }: { ambientLines?: string[] }) => (
    <div>
      <div>World renderer</div>
      {ambientLines.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  ),
  WorldMap: () => <div>World map</div>,
}));
vi.mock("@repo/game-world-content", () => ({
  getCharacterDefinition: () => null,
  getCompiledAssets: () => [],
  getExposedWorldParameters: () => [],
  getMainCharacterScriptForOccasion: (
    occasion: "app_open" | "character_tap",
  ) =>
    occasion === "app_open"
      ? {
          id: "main_character_app_open",
          occasion: "app_open",
          entryBeatId: "open_intro",
          beats: [
            {
              id: "open_intro",
              type: "line",
              text: "Hi {{childName}}. {{characterName}} is ready to wander with you.",
              nextBeatId: "open_action_branch",
            },
            {
              id: "open_action_branch",
              type: "branch",
              mode: "condition",
              routes: [
                {
                  id: "action_today",
                  condition: { type: "has_done_action_today" },
                  nextBeatId: "open_action_ai",
                },
                {
                  id: "default_open",
                  condition: { type: "always" },
                  nextBeatId: "open_default_line",
                },
              ],
            },
            {
              id: "open_action_ai",
              type: "ai_line",
              prompt:
                "Write one short playful line from {{characterName}} about {{childName}} doing {{latestActionName}} today.",
              fallbackText:
                "I heard you already did {{latestActionName}} today. That is a bright start.",
              skipOnFailure: false,
              nextBeatId: "open_wrap",
            },
            {
              id: "open_default_line",
              type: "line",
              text: "Everything is calm and ready whenever you want to play.",
              nextBeatId: "open_wrap",
            },
            {
              id: "open_wrap",
              type: "line",
              text: "Let’s explore.",
              nextBeatId: null,
            },
          ],
        }
      : {
          id: "main_character_character_tap",
          occasion: "character_tap",
          entryBeatId: "tap_intro",
          beats: [
            {
              id: "tap_intro",
              type: "line",
              text: "Tap hello.",
              nextBeatId: null,
            },
          ],
        },
  getPrefabInteractionScriptForWorld: () => ({
    entryBeatId: "inspect",
    beats: [
      {
        id: "inspect",
        type: "line",
        text: "{{prefabId}} hello.",
        nextBeatId: null,
      },
    ],
  }),
  getInitialWorldForScope: (scopeType: "child" | "family_shared") =>
    scopeType === "child"
      ? {
          id: "home_base",
          name: "Home Base",
          mapId: "storybook_map",
          contentRevision: "home_base_rev",
          scopeType: "child",
          width: 100,
          height: 100,
          background: {
            color: "#fff",
            accentColor: "#ddd",
            textureAssetKey: null,
            textureScale: 1,
          },
          objects: [],
          navigation: [],
          entryMessageTag: "daily_open",
        }
      : {
          id: "shared_garden",
          name: "Shared Garden",
          mapId: "storybook_map",
          contentRevision: "shared_garden_rev",
          scopeType: "family_shared",
          width: 100,
          height: 100,
          background: {
            color: "#fff",
            accentColor: "#ddd",
            textureAssetKey: null,
            textureScale: 1,
          },
          objects: [],
          navigation: [],
          entryMessageTag: "daily_open",
        },
  getPrimaryMapWorlds: () => [],
  getPrimaryCharacterDefinition: () => null,
  getPrimaryWorldMap: () => null,
}));
vi.mock("@repo/ui-native", () => ({
  AppButton: ({ label }: { label: string }) => <button>{label}</button>,
  Pill: ({ text }: { text: string }) => <div>{text}</div>,
  SectionHeading: ({ title, caption }: { title: string; caption?: string }) => (
    <div>
      <div>{title}</div>
      {caption ? <div>{caption}</div> : null}
    </div>
  ),
  Surface: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./kid-bottom-nav", () => ({
  KidBottomNav: ({
    onChange,
  }: {
    onChange: (value: "actions" | "points" | "quests" | "tickets") => void;
  }) => (
    <div>
      <button onClick={() => onChange("actions")}>Actions</button>
      <button onClick={() => onChange("points")}>Points</button>
      <button onClick={() => onChange("quests")}>Quests</button>
      <button onClick={() => onChange("tickets")}>Tickets</button>
    </div>
  ),
}));
vi.mock("./use-kid-world-cues", () => ({
  useKidWorldCues: () => undefined,
}));
vi.mock("./use-kid-world-persistence", () => ({
  useKidWorldPersistence: () => ({
    getInitialPersistentState: () => null,
    persistWorldState: vi.fn(),
  }),
}));

import { KidModeShell } from "./kid-mode-shell";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function openKidUiPanel() {
  fireEvent.click(screen.getAllByRole("button")[1]!);
}

describe("KidModeShell", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    mockUseQuery.mockReset();
    mockGenerateAiBeatLine.mockReset();
    mockMutation.mockReset();
    mockMutation.mockReturnValue(undefined);
    mockGenerateAiBeatLine.mockResolvedValue(null);
  });

  it("keeps hook order stable across loading and loaded renders", () => {
    const loadedHome = {
      worldStates: [],
      sharedUnlockedIds: [],
      unlockedIds: [],
      worldParameterValues: [],
      child: {
        avatarEmoji: "🙂",
        name: "Luna",
        selectedCharacterId: "spark",
        characterDisplayName: "Captain Comet",
        id: "child_1",
      },
      availableActions: [],
      balances: {},
      recentActivity: [],
      activeQuests: [],
      plannedQuests: [],
      completedQuests: [],
      canceledQuests: [],
      ticketCatalog: [],
      pointTypes: [],
      todayPointsSummary: {
        total: 0,
        byPointType: [],
        featured: null,
      },
    } as const;

    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? undefined : {},
    );

    const view = render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );
    const rendered = within(view.container);

    expect(screen.getByText("Loading kid mode...")).toBeTruthy();

    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? loadedHome : {},
    );

    view.rerender(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );

    expect(screen.getByText("World renderer")).toBeTruthy();
    expect(screen.getAllByRole("button").length).toBeGreaterThanOrEqual(2);
  });

  it("ignores stale ai beat results when the active child changes", async () => {
    const firstHome = {
      worldStates: [],
      sharedUnlockedIds: [],
      unlockedIds: [],
      worldParameterValues: [],
      child: {
        avatarEmoji: "🙂",
        name: "Luna",
        selectedCharacterId: "spark",
        characterDisplayName: "Captain Comet",
        id: "child_1",
      },
      availableActions: [],
      balances: {},
      recentActivity: [
        {
          id: "activity_1",
          title: "Brush teeth",
          kind: "action",
        },
      ],
      activeQuests: [],
      plannedQuests: [],
      completedQuests: [],
      canceledQuests: [],
      ticketCatalog: [],
      pointTypes: [],
      todayPointsSummary: {
        total: 0,
        byPointType: [],
        featured: null,
      },
    } as const;
    const secondHome = {
      ...firstHome,
      child: {
        ...firstHome.child,
        id: "child_2",
        name: "Nova",
        selectedCharacterId: "moss",
        characterDisplayName: "Pebble",
      },
    } as const;

    let currentHome: typeof firstHome | typeof secondHome = firstHome;
    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? currentHome : {},
    );

    const firstAi = deferred<string | null>();
    const secondAi = deferred<string | null>();

    mockGenerateAiBeatLine.mockImplementation(
      ({ context }: { context: { childId: string } }) =>
        context.childId === "child_2" ? secondAi.promise : firstAi.promise,
    );

    const view = render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );
    const rendered = within(view.container);

    await waitFor(() =>
      expect(mockGenerateAiBeatLine).toHaveBeenCalledWith(
        expect.objectContaining({
          context: expect.objectContaining({
            childId: "child_1",
            occasion: "app_open",
            characterVariables: expect.objectContaining({
              characterName: "Captain Comet",
            }),
          }),
        }),
      ),
    );

    currentHome = secondHome;
    view.rerender(
      <KidModeShell familyId="family_1" childId="child_2" onExit={vi.fn()} />,
    );

    await waitFor(() =>
      expect(
        mockGenerateAiBeatLine.mock.calls.some(
          ([args]) =>
            args.context.childId === "child_2" &&
            args.context.occasion === "app_open",
        ),
      ).toBe(true),
    );

    await act(async () => {
      firstAi.resolve("Old child line");
      await firstAi.promise;
    });

    expect(rendered.queryByText("Old child line")).toBeNull();

    await act(async () => {
      secondAi.resolve("New child line");
      await secondAi.promise;
    });

    await waitFor(() =>
      expect(rendered.getByText("New child line")).toBeTruthy(),
    );
    expect(rendered.queryByText("Old child line")).toBeNull();
  });

  it("shows a thinking line while ai is pending and falls back after 10 seconds", async () => {
    vi.useFakeTimers();

    try {
      const loadedHome = {
        worldStates: [],
        sharedUnlockedIds: [],
        unlockedIds: [],
        worldParameterValues: [],
        child: {
          avatarEmoji: "🙂",
          name: "Luna",
          selectedCharacterId: "spark",
          characterDisplayName: "Captain Comet",
          id: "child_1",
        },
        availableActions: [],
        balances: {},
        recentActivity: [
          {
            id: "activity_1",
            title: "Brush teeth",
            kind: "action",
          },
        ],
        activeQuests: [],
        plannedQuests: [],
        completedQuests: [],
        canceledQuests: [],
        ticketCatalog: [],
        pointTypes: [],
        todayPointsSummary: {
          total: 0,
          byPointType: [],
          featured: null,
        },
      } as const;

      mockUseQuery.mockImplementation((query) =>
        query === "kidHome" ? loadedHome : {},
      );
      mockGenerateAiBeatLine.mockImplementation(
        () => new Promise<string | null>(() => undefined),
      );

      render(
        <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
      );

      expect(
        screen.getByText("Hi Luna. Captain Comet is ready to wander with you."),
      ).toBeTruthy();
      expect(screen.queryByText("Captain Comet is thinking...")).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(301);
      });

      expect(screen.getByText("Captain Comet is thinking...")).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });

      expect(
        screen.getByText(
          "I heard you already did Brush teeth today. That is a bright start.",
        ),
      ).toBeTruthy();
      expect(screen.getByText("Let’s explore.")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("confirms action and ticket requests before sending them", async () => {
    const loadedHome = {
      worldStates: [],
      sharedUnlockedIds: [],
      unlockedIds: [],
      worldParameterValues: [],
      child: {
        avatarEmoji: "🙂",
        name: "Luna",
        selectedCharacterId: "spark",
        characterDisplayName: "Captain Comet",
        id: "child_1",
      },
      availableActions: [
        {
          id: "action_1",
          name: "Brush teeth",
          pointTypeId: "pt_1",
          pointsAwarded: 5,
          availability: {
            allowed: true,
            nextAvailableAt: null,
            windowUsage: 0,
          },
        },
      ],
      balances: {
        pt_1: 20,
      },
      recentActivity: [],
      activeQuests: [],
      plannedQuests: [],
      completedQuests: [],
      canceledQuests: [],
      ticketCatalog: [
        {
          id: "ticket_1",
          name: "Movie night",
          pointTypeId: "pt_1",
          costPoints: 15,
          affordable: true,
          availability: {
            allowed: true,
            nextAvailableAt: null,
            windowUsage: 0,
          },
        },
      ],
      pointTypes: [
        {
          id: "pt_1",
          name: "Stars",
        },
      ],
      todayPointsSummary: {
        total: 5,
        byPointType: [],
        featured: null,
      },
    } as const;

    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? loadedHome : {},
    );

    render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );

    openKidUiPanel();
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(screen.getByText("Did you do Brush teeth?")).toBeTruthy();
    expect(mockMutation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(screen.queryByText("Did you do Brush teeth?")).toBeNull();
    expect(mockMutation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));

    await waitFor(() =>
      expect(mockMutation).toHaveBeenCalledWith({
        familyId: "family_1",
        childId: "child_1",
        actionDefinitionId: "action_1",
      }),
    );

    mockMutation.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Tickets" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask Parent!" }));

    expect(screen.getByText("Do you want Movie night?")).toBeTruthy();
    expect(mockMutation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Yes" }));

    await waitFor(() =>
      expect(mockMutation).toHaveBeenCalledWith({
        familyId: "family_1",
        childId: "child_1",
        ticketDefinitionId: "ticket_1",
      }),
    );
  }, 15000);

  it("shows active, planned, and completed quests in separate sections", () => {
    const loadedHome = {
      worldStates: [],
      sharedUnlockedIds: [],
      unlockedIds: [],
      worldParameterValues: [],
      child: {
        avatarEmoji: "🙂",
        name: "Luna",
        selectedCharacterId: "spark",
        characterDisplayName: "Captain Comet",
        id: "child_1",
      },
      availableActions: [],
      balances: {},
      recentActivity: [],
      activeQuests: [
        {
          ownerScopeType: "child",
          ownerScopeId: "child_1",
          questId: "quest_1",
          questName: "Brush teeth twice",
          challengeLabel: "Do Brush teeth 2 times.",
          currentValue: 1,
          targetValue: 2,
          isCompleted: false,
          activatedAt: "2026-03-14T00:00:00.000Z",
          progressLabel: "1/2 done",
          unlockDefinitionId: "unlock_garden_lantern",
          unlockName: "Garden lantern",
        },
      ],
      plannedQuests: [
        {
          ownerScopeType: "child",
          ownerScopeId: "child_1",
          questId: "quest_2",
          queuePosition: 1,
          state: "queued",
          questName: "Garden parade",
          currentValue: 0,
          targetValue: 3,
          progressLabel: "0/3 done",
          activatedAt: null,
          completedAt: null,
          unlockDefinitionId: "unlock_garden_banner",
          unlockName: "Garden banner",
        },
      ],
      completedQuests: [
        {
          ownerScopeType: "child",
          ownerScopeId: "child_1",
          questId: "quest_3",
          queuePosition: 2,
          state: "completed",
          questName: "Cloud parade",
          currentValue: 3,
          targetValue: 3,
          progressLabel: "3/3 done",
          activatedAt: "2026-03-12T00:00:00.000Z",
          completedAt: "2026-03-13T00:00:00.000Z",
          unlockDefinitionId: "unlock_cloud_boat",
          unlockName: "Cloud boat",
        },
      ],
      canceledQuests: [],
      ticketCatalog: [],
      pointTypes: [],
      todayPointsSummary: {
        total: 0,
        byPointType: [],
        featured: null,
      },
    } as const;

    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? loadedHome : {},
    );

    render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );

    openKidUiPanel();
    fireEvent.click(screen.getByRole("button", { name: "Quests" }));

    expect(screen.getByText("Brush teeth twice")).toBeTruthy();
    expect(screen.getByText("Do Brush teeth 2 times.")).toBeTruthy();
    expect(screen.getByText("1/2 done")).toBeTruthy();
    expect(screen.getByText("Prize: Garden lantern")).toBeTruthy();
  });
});

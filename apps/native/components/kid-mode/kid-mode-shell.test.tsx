// @vitest-environment jsdom

import React, { type ReactNode } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseQuery, mockResolveOccasionRun, mockMutation } = vi.hoisted(
  () => ({
    mockUseQuery: vi.fn(),
    mockResolveOccasionRun: vi.fn(),
    mockMutation: vi.fn(),
  }),
);

// @ts-expect-error react-native-web is only used as a runtime mock in tests.
vi.mock("react-native", async () => await import("react-native-web"));
vi.mock("expo-status-bar", () => ({
  StatusBar: () => null,
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: ReactNode }) => <>{children}</>,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("convex/react", () => ({
  useAction: () => mockResolveOccasionRun,
  useMutation: () => mockMutation,
  useQuery: mockUseQuery,
}));
vi.mock("@repo/convex", () => ({
  api: {
    characterNode: { resolveOccasionRun: "resolveOccasionRun" },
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
            skyColor: "#fff",
            groundColor: "#eee",
            accentColor: "#ddd",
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
            skyColor: "#fff",
            groundColor: "#eee",
            accentColor: "#ddd",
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
  KidBottomNav: () => <div>Kid bottom nav</div>,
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

describe("KidModeShell", () => {
  beforeEach(() => {
    mockUseQuery.mockReset();
    mockResolveOccasionRun.mockReset();
    mockMutation.mockReset();
    mockMutation.mockReturnValue(undefined);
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
      },
      availableActions: [],
      balances: {},
      recentActivity: [],
      activeQuests: [],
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

    expect(screen.getByText("UI")).toBeTruthy();
    expect(screen.getByText("Map")).toBeTruthy();
  });

  it("ignores stale speech runs when the active child changes", async () => {
    const firstHome = {
      worldStates: [],
      sharedUnlockedIds: [],
      unlockedIds: [],
      worldParameterValues: [],
      child: {
        avatarEmoji: "🙂",
        name: "Luna",
        selectedCharacterId: "spark",
        id: "child_1",
      },
      availableActions: [],
      balances: {},
      recentActivity: [],
      activeQuests: [],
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
      },
    } as const;

    let currentHome: typeof firstHome | typeof secondHome = firstHome;
    mockUseQuery.mockImplementation((query) =>
      query === "kidHome" ? currentHome : {},
    );

    const firstRun = deferred<{
      generatedAt: string;
      lines: Array<{ beatId: string; text: string }>;
      occasion: "app_open";
      runId: string;
    } | null>();
    const secondRun = deferred<{
      generatedAt: string;
      lines: Array<{ beatId: string; text: string }>;
      occasion: "app_open";
      runId: string;
    } | null>();

    mockResolveOccasionRun.mockImplementation(
      ({ childId }: { childId: string }) =>
        childId === "child_2" ? secondRun.promise : firstRun.promise,
    );

    const view = render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );
    const rendered = within(view.container);

    await waitFor(() =>
      expect(mockResolveOccasionRun).toHaveBeenCalledWith(
        expect.objectContaining({
          childId: "child_1",
          occasion: "app_open",
        }),
      ),
    );

    currentHome = secondHome;
    view.rerender(
      <KidModeShell familyId="family_1" childId="child_2" onExit={vi.fn()} />,
    );

    await waitFor(() =>
      expect(
        mockResolveOccasionRun.mock.calls.some(
          ([args]) =>
            args.childId === "child_2" && args.occasion === "app_open",
        ),
      ).toBe(true),
    );

    await act(async () => {
      firstRun.resolve({
        runId: "run_1",
        occasion: "app_open",
        generatedAt: "2026-03-14T00:00:00.000Z",
        lines: [{ beatId: "intro", text: "Old child line" }],
      });
      await firstRun.promise;
    });

    expect(rendered.queryByText("Old child line")).toBeNull();

    await act(async () => {
      secondRun.resolve({
        runId: "run_2",
        occasion: "app_open",
        generatedAt: "2026-03-14T00:00:01.000Z",
        lines: [{ beatId: "intro", text: "New child line" }],
      });
      await secondRun.promise;
    });

    await waitFor(() =>
      expect(rendered.getByText("New child line")).toBeTruthy(),
    );
    expect(rendered.queryByText("Old child line")).toBeNull();
  });
});

// @vitest-environment jsdom

import React, { type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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
  useAction: () => vi.fn(),
  useMutation: () => vi.fn(),
  useQuery: vi.fn(),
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
  GameWorldRenderer: () => <div>World renderer</div>,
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

import { useQuery } from "convex/react";

import { KidModeShell } from "./kid-mode-shell";

const mockUseQuery = vi.mocked(useQuery);

describe("KidModeShell", () => {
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

    mockUseQuery.mockReturnValue(undefined);

    const view = render(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );

    expect(screen.getByText("Loading kid mode...")).toBeTruthy();

    mockUseQuery.mockReturnValue(loadedHome);

    view.rerender(
      <KidModeShell familyId="family_1" childId="child_1" onExit={vi.fn()} />,
    );

    expect(screen.getByText("UI")).toBeTruthy();
    expect(screen.getByText("Map")).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";

import {
  buildChildBootstrap,
  childSnapshotSchema,
  unityBridgeCommandSchema,
  unityBridgeEventSchema,
} from "./index";

describe("kids contracts", () => {
  it("parses a child bootstrap payload", () => {
    const bootstrap = buildChildBootstrap({
      launchContext: {
        familyId: "family_1",
        childId: "child_1",
        platform: "ios",
        channel: "development",
        launchedAt: "2026-03-16T00:00:00.000Z",
      },
      snapshot: {
        family: {
          id: "family_1",
          name: "Moon House",
          timezone: "Asia/Seoul",
          activeConfigVersionId: "cfg_1",
          createdAt: "2026-03-16T00:00:00.000Z",
        },
        child: {
          id: "child_1",
          familyId: "family_1",
          name: "Luna",
          colorHex: "#7CC6FE",
          avatarEmoji: "🌙",
          selectedCharacterId: "spark",
          characterDisplayName: "Spark",
          createdAt: "2026-03-16T00:00:00.000Z",
          sortOrder: 0,
        },
        pointTypes: [],
        balances: {},
        todayPointsSummary: {
          total: 0,
          byPointType: [],
          featured: null,
        },
        unlockedIds: [],
        sharedUnlockedIds: [],
        recentActivity: [],
        activeQuests: [],
        plannedQuests: [],
        completedQuests: [],
        canceledQuests: [],
        availableActions: [],
        ticketCatalog: [],
        worldStates: [],
        worldParameterValues: [],
        aiProfile: null,
        contentRelease: null,
        generatedAt: "2026-03-16T00:00:00.000Z",
      },
    });

    expect(childSnapshotSchema.parse(bootstrap.snapshot)).toEqual(
      bootstrap.snapshot,
    );
  });

  it("parses native -> unity commands and unity -> native events", () => {
    expect(
      unityBridgeCommandSchema.parse({
        kind: "error",
        payload: {
          code: "unity_missing",
          message: "Unity runtime not embedded.",
        },
      }),
    ).toMatchObject({ kind: "error" });

    expect(
      unityBridgeEventSchema.parse({
        kind: "request_ticket",
        payload: {
          familyId: "family_1",
          childId: "child_1",
          ticketDefinitionId: "ticket_1",
        },
      }),
    ).toMatchObject({ kind: "request_ticket" });
  });
});

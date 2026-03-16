import { describe, expect, it } from "vitest";

import { buildKidHomeView } from "./projections";

describe("buildKidHomeView", () => {
  it("only exposes the active child and family-shared world parameters", async () => {
    const db = {
      query(tableName: string) {
        return {
          withIndex(indexName: string, builder: (query: { eq: (field: string, value: unknown) => unknown }) => unknown) {
            void builder({
              eq() {
                return this;
              },
            });

            const result = {
              async collect() {
                switch (`${tableName}:${indexName}`) {
                  case "families:by_domain_id":
                    return [
                      {
                        id: "family_1",
                        name: "Grow",
                        timezone: "Asia/Seoul",
                        activeConfigVersionId: "cfg_pub",
                        parentPinHash: "hash",
                        createdAt: "2026-03-16T00:00:00.000Z",
                      },
                    ];
                  case "children:by_family":
                    return [
                      {
                        id: "child_1",
                        familyId: "family_1",
                        name: "Luna",
                        colorHex: "#FFAA00",
                        avatarEmoji: "🌱",
                        selectedCharacterId: "character_bunny",
                        characterDisplayName: "Luna",
                        createdAt: "2026-03-16T00:00:00.000Z",
                        sortOrder: 0,
                      },
                      {
                        id: "child_2",
                        familyId: "family_1",
                        name: "Milo",
                        colorHex: "#55AAFF",
                        avatarEmoji: "🌈",
                        selectedCharacterId: "character_bunny",
                        characterDisplayName: "Milo",
                        createdAt: "2026-03-16T00:00:00.000Z",
                        sortOrder: 1,
                      },
                    ];
                  case "configVersions:by_family_status":
                    return [
                      {
                        id: "cfg_pub",
                        familyId: "family_1",
                        label: "Published",
                        status: "published",
                        createdAt: "2026-03-16T00:00:00.000Z",
                        publishedAt: "2026-03-16T00:00:00.000Z",
                      },
                    ];
                  case "pointTypes:by_family_version":
                    return [
                      {
                        id: "points_star",
                        familyId: "family_1",
                        configVersionId: "cfg_pub",
                        name: "Stars",
                        icon: "star",
                        status: "active",
                        sortOrder: 0,
                      },
                      {
                        id: "points_old",
                        familyId: "family_1",
                        configVersionId: "cfg_pub",
                        name: "Old",
                        icon: "moon",
                        status: "archived",
                        sortOrder: 1,
                      },
                    ];
                  case "ticketDefinitions:by_family_version":
                    return [
                      {
                        id: "ticket_active",
                        familyId: "family_1",
                        configVersionId: "cfg_pub",
                        name: "Story time",
                        pointTypeId: "points_star",
                        costPoints: 5,
                        categoryId: undefined,
                        rateLimitPolicyJson: "{\"type\":\"none\"}",
                        status: "active",
                        sortOrder: 0,
                      },
                      {
                        id: "ticket_archived",
                        familyId: "family_1",
                        configVersionId: "cfg_pub",
                        name: "Old reward",
                        pointTypeId: "points_star",
                        costPoints: 99,
                        categoryId: undefined,
                        rateLimitPolicyJson: "{\"type\":\"none\"}",
                        status: "archived",
                        sortOrder: 1,
                      },
                    ];
                  case "actionDefinitions:by_family_version":
                  case "categories:by_family_version":
                  case "quests:by_family":
                  case "aiProfiles:by_family_version":
                  case "worldProfiles:by_family_version":
                  case "events:by_family":
                    return [];
                  case "worldParameterValues:by_family_parameter":
                    return [
                      {
                        id: "param_child",
                        familyId: "family_1",
                        ownerScopeType: "child",
                        ownerScopeId: "child_1",
                        parameterKey: "wallpaper",
                        value: "blue",
                        updatedAt: "2026-03-16T00:00:00.000Z",
                      },
                      {
                        id: "param_family",
                        familyId: "family_1",
                        ownerScopeType: "family_shared",
                        ownerScopeId: "family_1",
                        parameterKey: "gardenSeason",
                        value: "spring",
                        updatedAt: "2026-03-16T00:00:00.000Z",
                      },
                      {
                        id: "param_sibling",
                        familyId: "family_1",
                        ownerScopeType: "child",
                        ownerScopeId: "child_2",
                        parameterKey: "wallpaper",
                        value: "red",
                        updatedAt: "2026-03-16T00:00:00.000Z",
                      },
                    ];
                  case "worldStates:by_family_owner":
                    return [];
                  default:
                    throw new Error(`Unhandled query ${tableName}:${indexName}`);
                }
              },
              async unique() {
                const rows = await result.collect();
                return rows[0] ?? null;
              },
              async first() {
                const rows = await result.collect();
                return rows[0] ?? null;
              },
            };

            return result;
          },
        };
      },
    };

    const snapshot = await buildKidHomeView(
      { db } as never,
      "family_1",
      "child_1",
    );

    expect(snapshot.pointTypes.map((item) => item.id)).toEqual(["points_star"]);
    expect(snapshot.ticketCatalog.map((item) => item.id)).toEqual(["ticket_active"]);
    expect(snapshot.worldParameterValues.map((item) => item.id)).toEqual([
      "param_child",
      "param_family",
    ]);
  });
});

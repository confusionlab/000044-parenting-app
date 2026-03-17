using System;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class DemoBootstrapSeeder
    {
        private const string BridgeDirectoryName = "grow-bridge";
        private const string LocalStateDirectoryName = "grow-local-state";
        private const string BootstrapFileName = "bootstrap.json";
        private const string UnityBootstrapFileName = "unity-bootstrap.json";
        private const string DemoFamilyId = "family_demo";
        private const string DemoChildId = "child_demo";
        private const string DemoWorldId = "toy_box_demo";
        private const string DemoContentRevision = "toy_box_demo_v1";

        [MenuItem("Grow/Seed Demo Bootstrap")]
        public static void SeedDemoBootstrap()
        {
            var timestamp = DateTime.UtcNow.ToString("o");
            var bootstrap = BuildDemoBootstrapEnvelope(timestamp);
            var bootstrapJson = JsonConvert.SerializeObject(bootstrap, Formatting.Indented);
            var unitySeed = new BootstrapSeed
            {
                familyId = bootstrap.LaunchContext.FamilyId,
                childId = bootstrap.LaunchContext.ChildId,
                childName = bootstrap.Snapshot.Child.Name,
                releaseChannel = bootstrap.LaunchContext.Channel,
                contentVersion = bootstrap.Snapshot.ContentRelease?.Version ?? string.Empty,
                generatedAt = bootstrap.Snapshot.GeneratedAt,
                rawBootstrapJSON = bootstrapJson,
            };

            var bridgeDirectory = GetBridgeDirectoryPath();
            Directory.CreateDirectory(bridgeDirectory);
            File.WriteAllText(Path.Combine(bridgeDirectory, BootstrapFileName), bootstrapJson);
            File.WriteAllText(
                Path.Combine(bridgeDirectory, UnityBootstrapFileName),
                JsonConvert.SerializeObject(unitySeed, Formatting.Indented)
            );

            AssetDatabase.Refresh();
            Debug.Log("Seeded Grow demo bootstrap at " + bridgeDirectory);
        }

        [MenuItem("Grow/Clear Demo Bootstrap")]
        public static void ClearDemoBootstrap()
        {
            var bridgeDirectory = GetBridgeDirectoryPath();
            if (Directory.Exists(bridgeDirectory))
            {
                Directory.Delete(bridgeDirectory, true);
            }

            Debug.Log("Cleared Grow demo bootstrap at " + bridgeDirectory);
        }

        [MenuItem("Grow/Clear Local World State")]
        public static void ClearLocalWorldState()
        {
            var localStateDirectory = GetLocalStateDirectoryPath();
            if (Directory.Exists(localStateDirectory))
            {
                Directory.Delete(localStateDirectory, true);
            }

            Debug.Log("Cleared Grow local world state at " + localStateDirectory);
        }

        [MenuItem("Grow/Open Persistent Data Folder")]
        public static void OpenPersistentDataFolder()
        {
            EditorUtility.RevealInFinder(GetPersistentDataPath());
        }

        private static ChildBootstrapEnvelope BuildDemoBootstrapEnvelope(string timestamp)
        {
            return new ChildBootstrapEnvelope
            {
                LaunchContext = new ChildLaunchContext
                {
                    FamilyId = DemoFamilyId,
                    ChildId = DemoChildId,
                    Platform = "unity_editor",
                    Channel = "development",
                    LaunchedAt = timestamp,
                },
                Snapshot = new ChildSnapshot
                {
                    Family = new FamilySnapshot
                    {
                        Id = DemoFamilyId,
                        Name = "Demo Family",
                        Timezone = "America/Los_Angeles",
                        CreatedAt = timestamp,
                    },
                    Child = new ChildProfileSnapshot
                    {
                        Id = DemoChildId,
                        FamilyId = DemoFamilyId,
                        Name = "Milo",
                        ColorHex = "#F7A955",
                        AvatarEmoji = "🦊",
                        SelectedCharacterId = "cat",
                        CharacterDisplayName = "Sunny",
                        CreatedAt = timestamp,
                        SortOrder = 0,
                    },
                    PointTypes = new System.Collections.Generic.List<PointTypeSnapshot>
                    {
                        new PointTypeSnapshot
                        {
                            Id = "stars",
                            FamilyId = DemoFamilyId,
                            Name = "Stars",
                            Icon = "star",
                            Status = "active",
                            SortOrder = 0,
                        },
                    },
                    Balances = new System.Collections.Generic.Dictionary<string, int>
                    {
                        ["stars"] = 8,
                    },
                    TodayPointsSummary = new TodayPointsSummarySnapshot
                    {
                        Total = 3,
                        Featured = new PointSummarySnapshot
                        {
                            PointTypeId = "stars",
                            PointTypeName = "Stars",
                            Amount = 3,
                        },
                        ByPointType = new System.Collections.Generic.List<PointSummarySnapshot>
                        {
                            new PointSummarySnapshot
                            {
                                PointTypeId = "stars",
                                PointTypeName = "Stars",
                                Amount = 3,
                            },
                        },
                    },
                    UnlockedIds = new System.Collections.Generic.List<string>(),
                    SharedUnlockedIds = new System.Collections.Generic.List<string>
                    {
                        "unlock_demo_statue",
                    },
                    ActiveQuests = new System.Collections.Generic.List<QuestProgressSnapshot>
                    {
                        new QuestProgressSnapshot
                        {
                            QuestId = "quest_cleanup_streak",
                            OwnerScopeType = "child",
                            OwnerScopeId = DemoChildId,
                            CurrentValue = 1,
                            TargetValue = 3,
                            IsCompleted = false,
                            ActivatedAt = timestamp,
                            QuestName = "Cleanup streak",
                            ChallengeLabel = "Do Help clean up 3 times.",
                            ProgressLabel = "1/3 done",
                            UnlockDefinitionId = "unlock_demo_statue",
                            UnlockName = "Statue surprise",
                        },
                    },
                    PlannedQuests = new System.Collections.Generic.List<QuestBookEntrySnapshot>
                    {
                        new QuestBookEntrySnapshot
                        {
                            QuestId = "quest_story_helper",
                            OwnerScopeType = "child",
                            OwnerScopeId = DemoChildId,
                            QueuePosition = 1,
                            State = "queued",
                            QuestName = "Story helper",
                            CurrentValue = 0,
                            TargetValue = 2,
                            ProgressLabel = "Ready next",
                            ActivatedAt = null,
                            CompletedAt = null,
                            UnlockDefinitionId = null,
                            UnlockName = null,
                        },
                    },
                    CompletedQuests = new System.Collections.Generic.List<QuestBookEntrySnapshot>
                    {
                        new QuestBookEntrySnapshot
                        {
                            QuestId = "quest_brush_streak",
                            OwnerScopeType = "child",
                            OwnerScopeId = DemoChildId,
                            QueuePosition = 2,
                            State = "completed",
                            QuestName = "Brush streak",
                            CurrentValue = 2,
                            TargetValue = 2,
                            ProgressLabel = "2/2 done",
                            ActivatedAt = timestamp,
                            CompletedAt = timestamp,
                            UnlockDefinitionId = "unlock_demo_statue",
                            UnlockName = "Statue surprise",
                        },
                    },
                    CanceledQuests = new System.Collections.Generic.List<QuestBookEntrySnapshot>
                    {
                        new QuestBookEntrySnapshot
                        {
                            QuestId = "quest_tidy_table",
                            OwnerScopeType = "child",
                            OwnerScopeId = DemoChildId,
                            QueuePosition = 3,
                            State = "canceled",
                            QuestName = "Tidy table",
                            CurrentValue = 0,
                            TargetValue = 2,
                            ProgressLabel = "0/2 done",
                            ActivatedAt = null,
                            CompletedAt = null,
                            UnlockDefinitionId = null,
                            UnlockName = null,
                        },
                    },
                    AvailableActions = BuildDemoActions(),
                    TicketCatalog = new System.Collections.Generic.List<TicketCatalogEntrySnapshot>
                    {
                        new TicketCatalogEntrySnapshot
                        {
                            Id = "ticket_story_time",
                            FamilyId = DemoFamilyId,
                            Name = "Story time",
                            PointTypeId = "stars",
                            CostPoints = 5,
                            Status = "active",
                            SortOrder = 0,
                            Affordable = true,
                            Availability = new RateLimitSnapshot
                            {
                                Allowed = true,
                                WindowUsage = 0,
                            },
                        },
                    },
                    WorldStates = new System.Collections.Generic.List<WorldStateSnapshot>
                    {
                        new WorldStateSnapshot
                        {
                            Id = "world_child_demo",
                            OwnerScopeType = "child",
                            OwnerScopeId = DemoChildId,
                            WorldId = DemoWorldId,
                            ContentRevision = DemoContentRevision,
                            UpdatedAt = timestamp,
                            State = new JObject
                            {
                                ["inventoryItems"] = new JArray(),
                                ["lampOn"] = false,
                                ["appleDelivered"] = false,
                            },
                        },
                    },
                    WorldParameterValues = new System.Collections.Generic.List<WorldParameterValueSnapshot>(),
                    ContentRelease = new ContentReleaseSnapshot
                    {
                        Id = "release_demo",
                        Platform = "ios",
                        Channel = "development",
                        Version = DemoContentRevision,
                        UnityVersion = Application.unityVersion,
                        Status = "published",
                        CreatedAt = timestamp,
                        PublishedAt = timestamp,
                    },
                    GeneratedAt = timestamp,
                },
            };
        }

        private static string GetBridgeDirectoryPath()
        {
            return Path.Combine(GetPersistentDataPath(), BridgeDirectoryName);
        }

        private static string GetLocalStateDirectoryPath()
        {
            return Path.Combine(GetPersistentDataPath(), LocalStateDirectoryName);
        }

        private static string GetPersistentDataPath()
        {
            return Application.persistentDataPath;
        }

        private static System.Collections.Generic.List<ActionCatalogEntrySnapshot> BuildDemoActions()
        {
            return new System.Collections.Generic.List<ActionCatalogEntrySnapshot>
            {
                CreateDemoAction("eat_avocado", "Eat avocado", 3, 0),
                CreateDemoAction("drink_water", "Drink water", 2, 1),
                CreateDemoAction("brush_teeth", "Brush teeth", 2, 2),
                CreateDemoAction("put_away_toys", "Put away toys", 3, 3),
                CreateDemoAction("make_bed", "Make bed", 4, 4),
                CreateDemoAction("feed_cat", "Feed cat", 2, 5),
                CreateDemoAction("read_book", "Read book", 3, 6),
                CreateDemoAction("help_set_table", "Help set table", 4, 7),
                CreateDemoAction("pack_bag", "Pack bag", 5, 8),
            };
        }

        private static ActionCatalogEntrySnapshot CreateDemoAction(string id, string name, int pointsAwarded, int sortOrder)
        {
            return new ActionCatalogEntrySnapshot
            {
                Id = id,
                FamilyId = DemoFamilyId,
                Name = name,
                PointTypeId = "stars",
                PointsAwarded = pointsAwarded,
                Status = "active",
                SortOrder = sortOrder,
                Availability = new RateLimitSnapshot
                {
                    Allowed = true,
                    WindowUsage = 0,
                },
            };
        }
    }
}

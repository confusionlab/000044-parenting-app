import Foundation
@preconcurrency import ConvexMobile

enum JSONValue: Codable, Equatable {
  case string(String)
  case number(Double)
  case bool(Bool)
  case object([String: JSONValue])
  case array([JSONValue])
  case null

  init(from decoder: Decoder) throws {
    let container = try decoder.singleValueContainer()

    if container.decodeNil() {
      self = .null
    } else if let value = try? container.decode(Bool.self) {
      self = .bool(value)
    } else if let value = try? container.decode(Double.self) {
      self = .number(value)
    } else if let value = try? container.decode(String.self) {
      self = .string(value)
    } else if let value = try? container.decode([String: JSONValue].self) {
      self = .object(value)
    } else if let value = try? container.decode([JSONValue].self) {
      self = .array(value)
    } else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Unsupported JSON value.")
    }
  }

  func encode(to encoder: Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case .string(let value):
      try container.encode(value)
    case .number(let value):
      try container.encode(value)
    case .bool(let value):
      try container.encode(value)
    case .object(let value):
      try container.encode(value)
    case .array(let value):
      try container.encode(value)
    case .null:
      try container.encodeNil()
    }
  }
}

private extension KeyedDecodingContainer {
  func decodeLossyInt(forKey key: Key) throws -> Int {
    if let value = try? decode(Int.self, forKey: key) {
      return value
    }

    if let value = try? decode(Double.self, forKey: key) {
      return Int(value)
    }

    throw DecodingError.dataCorruptedError(
      forKey: key,
      in: self,
      debugDescription: "Expected integer-like numeric value."
    )
  }
}

struct ChildFamilySnapshot: Codable, Equatable {
  let id: String
  let name: String
  let timezone: String
  let activeConfigVersionId: String?
  let createdAt: String
}

struct ChildProfileSnapshot: Codable, Equatable {
  let id: String
  let familyId: String
  let name: String
  let colorHex: String
  let avatarEmoji: String
  let selectedCharacterId: String
  let characterDisplayName: String
  let createdAt: String
  let sortOrder: Int

  private enum CodingKeys: String, CodingKey {
    case id
    case familyId
    case name
    case colorHex
    case avatarEmoji
    case selectedCharacterId
    case characterDisplayName
    case createdAt
    case sortOrder
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    familyId = try container.decode(String.self, forKey: .familyId)
    name = try container.decode(String.self, forKey: .name)
    colorHex = try container.decode(String.self, forKey: .colorHex)
    avatarEmoji = try container.decode(String.self, forKey: .avatarEmoji)
    selectedCharacterId = try container.decode(String.self, forKey: .selectedCharacterId)
    characterDisplayName = try container.decode(String.self, forKey: .characterDisplayName)
    createdAt = try container.decode(String.self, forKey: .createdAt)
    sortOrder = try container.decodeLossyInt(forKey: .sortOrder)
  }
}

struct PointTypeSnapshot: Codable, Equatable, Identifiable {
  let id: String
  let familyId: String
  let name: String
  let icon: String
  let status: String
  let sortOrder: Int

  private enum CodingKeys: String, CodingKey {
    case id
    case familyId
    case name
    case icon
    case status
    case sortOrder
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    familyId = try container.decode(String.self, forKey: .familyId)
    name = try container.decode(String.self, forKey: .name)
    icon = try container.decode(String.self, forKey: .icon)
    status = try container.decode(String.self, forKey: .status)
    sortOrder = try container.decodeLossyInt(forKey: .sortOrder)
  }
}

struct PointSummarySnapshot: Codable, Equatable, Identifiable {
  let pointTypeId: String
  let pointTypeName: String
  let amount: Int

  var id: String { pointTypeId }
}

struct TodayPointsSummarySnapshot: Codable, Equatable {
  let total: Int
  let byPointType: [PointSummarySnapshot]
  let featured: PointSummarySnapshot?
}

struct ActivityEntrySnapshot: Codable, Equatable, Identifiable {
  let id: String
  let childId: String
  let occurredAt: String
  let title: String
  let subtitle: String
  let kind: String
}

struct QuestProgressSnapshot: Codable, Equatable, Identifiable {
  let questId: String
  let ownerScopeType: String
  let ownerScopeId: String
  let currentValue: Int
  let targetValue: Int
  let isCompleted: Bool
  let activatedAt: String
  let questName: String
  let challengeLabel: String
  let progressLabel: String
  let unlockDefinitionId: String?
  let unlockName: String?

  var id: String { questId }
}

struct QuestBookEntrySnapshot: Codable, Equatable, Identifiable {
  let questId: String
  let ownerScopeType: String
  let ownerScopeId: String
  let queuePosition: Int
  let state: String
  let questName: String
  let currentValue: Int
  let targetValue: Int
  let progressLabel: String
  let activatedAt: String?
  let completedAt: String?
  let unlockDefinitionId: String?
  let unlockName: String?

  var id: String { questId }

  private enum CodingKeys: String, CodingKey {
    case questId
    case ownerScopeType
    case ownerScopeId
    case queuePosition
    case state
    case questName
    case currentValue
    case targetValue
    case progressLabel
    case activatedAt
    case completedAt
    case unlockDefinitionId
    case unlockName
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    questId = try container.decode(String.self, forKey: .questId)
    ownerScopeType = try container.decode(String.self, forKey: .ownerScopeType)
    ownerScopeId = try container.decode(String.self, forKey: .ownerScopeId)
    queuePosition = try container.decodeLossyInt(forKey: .queuePosition)
    state = try container.decode(String.self, forKey: .state)
    questName = try container.decode(String.self, forKey: .questName)
    currentValue = try container.decodeLossyInt(forKey: .currentValue)
    targetValue = try container.decodeLossyInt(forKey: .targetValue)
    progressLabel = try container.decode(String.self, forKey: .progressLabel)
    activatedAt = try container.decodeIfPresent(String.self, forKey: .activatedAt)
    completedAt = try container.decodeIfPresent(String.self, forKey: .completedAt)
    unlockDefinitionId = try container.decodeIfPresent(String.self, forKey: .unlockDefinitionId)
    unlockName = try container.decodeIfPresent(String.self, forKey: .unlockName)
  }
}

struct RateLimitSnapshot: Codable, Equatable {
  let allowed: Bool
  let nextAvailableAt: String?
  let windowUsage: Int
}

struct ActionCatalogEntrySnapshot: Codable, Equatable, Identifiable {
  let id: String
  let familyId: String
  let name: String
  let pointTypeId: String
  let pointsAwarded: Int
  let categoryId: String?
  let rateLimitPolicy: JSONValue
  let status: String
  let sortOrder: Int
  let availability: RateLimitSnapshot

  private enum CodingKeys: String, CodingKey {
    case id
    case familyId
    case name
    case pointTypeId
    case pointsAwarded
    case categoryId
    case rateLimitPolicy
    case status
    case sortOrder
    case availability
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    id = try container.decode(String.self, forKey: .id)
    familyId = try container.decode(String.self, forKey: .familyId)
    name = try container.decode(String.self, forKey: .name)
    pointTypeId = try container.decode(String.self, forKey: .pointTypeId)
    pointsAwarded = try container.decodeLossyInt(forKey: .pointsAwarded)
    categoryId = try container.decodeIfPresent(String.self, forKey: .categoryId)
    rateLimitPolicy = try container.decode(JSONValue.self, forKey: .rateLimitPolicy)
    status = try container.decode(String.self, forKey: .status)
    sortOrder = try container.decodeLossyInt(forKey: .sortOrder)
    availability = try container.decode(RateLimitSnapshot.self, forKey: .availability)
  }
}

struct TicketCatalogEntrySnapshot: Codable, Equatable, Identifiable {
  let id: String
  let familyId: String
  let name: String
  let pointTypeId: String
  let costPoints: Int
  let categoryId: String?
  let rateLimitPolicy: JSONValue
  let status: String
  let sortOrder: Int
  let affordable: Bool
  let availability: RateLimitSnapshot
}

struct WorldStateSnapshot: Codable, Equatable, Identifiable {
  let id: String
  let ownerScopeType: String
  let ownerScopeId: String
  let worldId: String
  let contentRevision: String
  let state: [String: JSONValue]
  let updatedAt: String
}

struct WorldParameterValueSnapshot: Codable, Equatable, Identifiable {
  let id: String
  let familyId: String
  let ownerScopeType: String
  let ownerScopeId: String
  let parameterKey: String
  let value: JSONValue
  let updatedAt: String
}

struct AiProfileSnapshot: Codable, Equatable {
  let id: String
  let familyId: String
  let tonePrefs: [String]
  let communicationPrefs: [String]
  let childContext: [String]
  let specialDays: [SpecialDay]
  let safetyStatus: String
  let updatedAt: String

  struct SpecialDay: Codable, Equatable {
    let label: String
    let date: String
  }
}

struct ContentReleaseSnapshot: Codable, Equatable {
  let id: String
  let platform: String
  let channel: String
  let version: String
  let unityVersion: String
  let catalogUrl: String
  let hashUrl: String
  let baseUrl: String
  let status: String
  let createdAt: String
  let publishedAt: String?
}

struct ChildSnapshot: Codable, Equatable {
  let family: ChildFamilySnapshot
  let child: ChildProfileSnapshot
  let pointTypes: [PointTypeSnapshot]
  let balances: [String: Int]
  let todayPointsSummary: TodayPointsSummarySnapshot
  let unlockedIds: [String]
  let sharedUnlockedIds: [String]
  let recentActivity: [ActivityEntrySnapshot]
  let activeQuests: [QuestProgressSnapshot]
  let plannedQuests: [QuestBookEntrySnapshot]
  let completedQuests: [QuestBookEntrySnapshot]
  let canceledQuests: [QuestBookEntrySnapshot]
  let availableActions: [ActionCatalogEntrySnapshot]
  let ticketCatalog: [TicketCatalogEntrySnapshot]
  let worldStates: [WorldStateSnapshot]
  let worldParameterValues: [WorldParameterValueSnapshot]
  let aiProfile: AiProfileSnapshot?
  let contentRelease: ContentReleaseSnapshot?
  let generatedAt: String
}

struct ChildBootstrapEnvelope: Codable, Equatable {
  let launchContext: LaunchContext
  let snapshot: ChildSnapshot

  struct LaunchContext: Codable, Equatable {
    let familyId: String
    let childId: String
    let platform: String
    let channel: String
    let launchedAt: String
  }
}

struct ChildSelectorEnvelope: Codable, Equatable {
  let authenticated: Bool
  let family: ChildFamilySnapshot?
  let children: [ChildProfileSnapshot]
}

enum UnityBridgeEvent: Decodable {
  case ready
  case openMenu
  case refreshSnapshot
  case requestTicket(RequestTicketPayload)
  case requestActionCredit(RequestActionCreditPayload)
  case generateAiBeatLine(GenerateAiBeatLinePayload)

  struct RequestTicketPayload: Decodable {
    let familyId: String
    let childId: String
    let ticketDefinitionId: String
  }

  struct RequestActionCreditPayload: Decodable {
    let familyId: String
    let childId: String
    let actionDefinitionId: String
    let noteText: String?
  }

  struct AiBeatContextPayload: Codable, Equatable {
    let version: String
    let familyId: String
    let childId: String
    let childName: String
    let selectedCharacterId: String
    let characterVariables: [String: String]
    let worldId: String?
    let prefabId: String?
    let occasion: String
    let activeQuestCount: Int
    let hasAnyPointsToday: Bool
    let totalPointsToday: Int
    let pointsBreakdownToday: String
    let latestActionName: String?
    let recentActionNames: [String]
    let recentUnlockName: String?
  }

  struct GenerateAiBeatLinePayload: Decodable {
    let requestId: String
    let familyId: String
    let prompt: String
    let context: AiBeatContextPayload
  }

  private enum CodingKeys: String, CodingKey {
    case kind
    case payload
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    let kind = try container.decode(String.self, forKey: .kind)

    switch kind {
    case "ready":
      self = .ready
    case "open_menu":
      self = .openMenu
    case "refresh_snapshot":
      self = .refreshSnapshot
    case "request_ticket":
      self = .requestTicket(try container.decode(RequestTicketPayload.self, forKey: .payload))
    case "request_action_credit":
      self = .requestActionCredit(try container.decode(RequestActionCreditPayload.self, forKey: .payload))
    case "generate_ai_beat_line":
      self = .generateAiBeatLine(try container.decode(GenerateAiBeatLinePayload.self, forKey: .payload))
    default:
      throw DecodingError.dataCorruptedError(
        forKey: .kind,
        in: container,
        debugDescription: "Unsupported Unity bridge event: \(kind)"
      )
    }
  }
}

extension UnityBridgeEvent.AiBeatContextPayload {
  var convexDictionary: [String: ConvexEncodable?] {
    let characterVariablePayload = characterVariables.reduce(into: [String: ConvexEncodable?]()) { partialResult, entry in
      partialResult[entry.key] = entry.value
    }

    return [
      "version": version,
      "familyId": familyId,
      "childId": childId,
      "childName": childName,
      "selectedCharacterId": selectedCharacterId,
      "characterVariables": characterVariablePayload,
      "worldId": worldId,
      "prefabId": prefabId,
      "occasion": occasion,
      "activeQuestCount": activeQuestCount,
      "hasAnyPointsToday": hasAnyPointsToday,
      "totalPointsToday": totalPointsToday,
      "pointsBreakdownToday": pointsBreakdownToday,
      "latestActionName": latestActionName,
      "recentActionNames": recentActionNames.map { $0 as ConvexEncodable? },
      "recentUnlockName": recentUnlockName,
    ]
  }
}

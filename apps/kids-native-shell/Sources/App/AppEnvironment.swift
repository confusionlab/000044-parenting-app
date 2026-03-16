import Foundation

enum GrowKidsEnvironmentError: LocalizedError {
  case missingValue(String)

  var errorDescription: String? {
    switch self {
    case .missingValue(let key):
      return "Missing \(key)."
    }
  }
}

struct AppEnvironment {
  static let shared = AppEnvironment()

  let clerkPublishableKey: String?
  let convexURL: String?
  let releaseChannel: String
  let appScheme: String

  init(bundle: Bundle = .main) {
    let processEnvironment = ProcessInfo.processInfo.environment
    clerkPublishableKey = Self.normalized(processEnvironment["GROW_CLERK_PUBLISHABLE_KEY"])
      ?? Self.normalized(bundle.object(forInfoDictionaryKey: "GROW_CLERK_PUBLISHABLE_KEY") as? String)
    convexURL = Self.normalized(processEnvironment["GROW_CONVEX_URL"])
      ?? Self.normalized(bundle.object(forInfoDictionaryKey: "GROW_CONVEX_URL") as? String)
    releaseChannel = Self.normalized(processEnvironment["GROW_RELEASE_CHANNEL"])
      ?? Self.normalized(bundle.object(forInfoDictionaryKey: "GROW_RELEASE_CHANNEL") as? String)
      ?? "development"
    appScheme = Self.normalized(processEnvironment["GROW_APP_SCHEME"])
      ?? Self.normalized(bundle.object(forInfoDictionaryKey: "GROW_APP_SCHEME") as? String)
      ?? "grow-kids"
  }

  var configurationIssues: [String] {
    var issues: [String] = []
    if Self.normalized(clerkPublishableKey) == nil {
      issues.append("Missing Clerk publishable key")
    }
    if Self.normalized(convexURL) == nil {
      issues.append("Missing Convex deployment URL")
    }
    return issues
  }

  var isConfigured: Bool {
    configurationIssues.isEmpty
  }

  var clerkRedirectURL: String {
    "\(appScheme)://callback"
  }

  func requireClerkPublishableKey() throws -> String {
    guard let value = Self.normalized(clerkPublishableKey) else {
      throw GrowKidsEnvironmentError.missingValue("GROW_CLERK_PUBLISHABLE_KEY")
    }
    return value
  }

  func requireConvexURL() throws -> String {
    guard let value = Self.normalized(convexURL) else {
      throw GrowKidsEnvironmentError.missingValue("GROW_CONVEX_URL")
    }
    return value
  }

  private static func normalized(_ value: String?) -> String? {
    guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
      return nil
    }
    if trimmed.hasPrefix("$(") && trimmed.hasSuffix(")") {
      return nil
    }
    return trimmed
  }
}

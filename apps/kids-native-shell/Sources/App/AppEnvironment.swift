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
  let parentAppScheme: String

  init(bundle: Bundle = .main) {
    clerkPublishableKey = bundle.object(forInfoDictionaryKey: "GROW_CLERK_PUBLISHABLE_KEY") as? String
    convexURL = bundle.object(forInfoDictionaryKey: "GROW_CONVEX_URL") as? String
    releaseChannel = (bundle.object(forInfoDictionaryKey: "GROW_RELEASE_CHANNEL") as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .lowercased() ?? "development"
    appScheme = (bundle.object(forInfoDictionaryKey: "GROW_APP_SCHEME") as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? "grow-kids"
    parentAppScheme = (bundle.object(forInfoDictionaryKey: "GROW_PARENT_APP_SCHEME") as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? "com.confusionlab.parenting"
  }

  var configurationIssues: [String] {
    var issues: [String] = []
    if normalized(clerkPublishableKey) == nil {
      issues.append("Missing Clerk publishable key")
    }
    if normalized(convexURL) == nil {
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
    guard let value = normalized(clerkPublishableKey) else {
      throw GrowKidsEnvironmentError.missingValue("GROW_CLERK_PUBLISHABLE_KEY")
    }
    return value
  }

  func requireConvexURL() throws -> String {
    guard let value = normalized(convexURL) else {
      throw GrowKidsEnvironmentError.missingValue("GROW_CONVEX_URL")
    }
    return value
  }

  private func normalized(_ value: String?) -> String? {
    guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
      return nil
    }
    return trimmed
  }
}

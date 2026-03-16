import Foundation

struct ChildLaunchContext: Codable, Equatable {
  let familyId: String
  let childId: String

  static let storageKey = "grow.childLaunchContext"
}

enum ChildLaunchContextParser {
  static func parse(url: URL, expectedScheme: String) -> ChildLaunchContext? {
    guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
      return nil
    }

    let normalizedScheme = components.scheme?.lowercased()
    guard normalizedScheme == expectedScheme.lowercased() else {
      return nil
    }

    let destination = components.host?.lowercased() ??
      components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
    guard destination == "launch" else {
      return nil
    }

    let familyId = components.queryItems?.first(where: { $0.name == "familyId" })?.value
    let childId = components.queryItems?.first(where: { $0.name == "childId" })?.value

    guard let familyId, !familyId.isEmpty, let childId, !childId.isEmpty else {
      return nil
    }

    return ChildLaunchContext(familyId: familyId, childId: childId)
  }
}

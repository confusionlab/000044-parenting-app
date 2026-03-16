import Foundation

struct SelectedChildContext: Codable, Equatable {
  let familyId: String
  let childId: String

  static let storageKey = "grow.selectedChildContext"
}

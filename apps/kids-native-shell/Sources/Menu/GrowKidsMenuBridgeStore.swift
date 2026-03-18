import Foundation

@MainActor
@objcMembers
final class GrowKidsMenuBridgeStore: NSObject {
  static let stateDidChangeNotificationName = "GrowKidsMenuStateDidChange"
  static let requestResultNotificationName = "GrowKidsMenuRequestResult"
  @objc(sharedStore) static let shared = GrowKidsMenuBridgeStore()

  weak var sessionStore: AppSessionStore?
  private(set) var bootstrap: ChildBootstrapEnvelope?
  private(set) var runtimeErrorMessage: String?

  func bind(sessionStore: AppSessionStore) {
    self.sessionStore = sessionStore
  }

  func currentInitialProperties() -> NSDictionary {
    [
      "bootstrap": serializeBootstrap(bootstrap) ?? NSNull(),
      "runtimeErrorMessage": runtimeErrorMessage ?? NSNull(),
    ]
  }

  func updateBootstrap(_ bootstrap: ChildBootstrapEnvelope?) {
    self.bootstrap = bootstrap
    publishStateChanged()
  }

  func updateRuntimeError(_ runtimeErrorMessage: String?) {
    self.runtimeErrorMessage = runtimeErrorMessage
    publishStateChanged()
  }

  func closeMenu() {
    ChildPresentationStore.shared.closeMenu()
  }

  func refreshSnapshot() {
    sessionStore?.refreshSnapshotFromMenu()
  }

  func requestTicket(_ ticketDefinitionId: String) {
    Task { @MainActor [weak self] in
      await self?.sessionStore?.requestTicketFromMenu(ticketDefinitionId)
    }
  }

  func requestActionCredit(_ actionDefinitionId: String, noteText: String?) {
    Task { @MainActor [weak self] in
      await self?.sessionStore?.requestActionCreditFromMenu(
        actionDefinitionId,
        noteText: noteText
      )
    }
  }

  func publishRequestResult(requestKind: String, success: Bool, message: String?) {
    NotificationCenter.default.post(
      name: Notification.Name(Self.requestResultNotificationName),
      object: nil,
      userInfo: [
        "requestKind": requestKind,
        "success": success,
        "message": message ?? NSNull(),
      ]
    )
  }

  private func publishStateChanged() {
    NotificationCenter.default.post(
      name: Notification.Name(Self.stateDidChangeNotificationName),
      object: nil,
      userInfo: [
        "bootstrap": serializeBootstrap(bootstrap) ?? NSNull(),
        "runtimeErrorMessage": runtimeErrorMessage ?? NSNull(),
      ]
    )
  }

  private func serializeBootstrap(_ bootstrap: ChildBootstrapEnvelope?) -> Any? {
    guard let bootstrap else {
      return nil
    }

    do {
      let encoder = JSONEncoder()
      let data = try encoder.encode(bootstrap)
      return try JSONSerialization.jsonObject(with: data)
    } catch {
      return nil
    }
  }
}

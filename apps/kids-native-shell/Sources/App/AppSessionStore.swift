import ClerkConvex
import ClerkKit
@preconcurrency import Combine
@preconcurrency import ConvexMobile
import Foundation

@MainActor
final class AppSessionStore: ObservableObject {
  private enum AuthStatus {
    case loading
    case unauthenticated
    case authenticated
  }

  enum State {
    case loadingAuth
    case unauthenticated
    case awaitingLaunchContext
    case loadingSnapshot
    case ready(ChildBootstrapEnvelope)
    case failure(String)
  }

  @Published private(set) var state: State = .loadingAuth
  @Published private(set) var latestLaunchContext: ChildLaunchContext?
  @Published private(set) var runtimeErrorMessage: String?

  private let environment: AppEnvironment
  private let bootstrapFileStore: BootstrapFileStore
  private let defaults: UserDefaults
  private let convexClient: ConvexClientWithAuth<String>?
  private var authSubscription: AnyCancellable?
  private var bootstrapSubscription: AnyCancellable?
  private var notificationObserver: NSObjectProtocol?
  private var authStatus: AuthStatus = .loading
  private var activeSubscriptionContext: ChildLaunchContext?
  private var hasRecordedLaunch = false
  private var lastReadyBootstrap: ChildBootstrapEnvelope?

  init(
    environment: AppEnvironment = .shared,
    bootstrapFileStore: BootstrapFileStore = BootstrapFileStore(),
    defaults: UserDefaults = .standard
  ) {
    self.environment = environment
    self.bootstrapFileStore = bootstrapFileStore
    self.defaults = defaults
    if let convexURL = try? environment.requireConvexURL() {
      convexClient = ConvexClientWithAuth(
        deploymentUrl: convexURL,
        authProvider: ClerkConvexAuthProvider()
      )
    } else {
      convexClient = nil
    }
    latestLaunchContext = loadPersistedLaunchContext()
    observeUnityEvents()
    startAuthObservation()
  }

  func handleIncomingURL(_ url: URL) {
    guard let context = ChildLaunchContextParser.parse(
      url: url,
      expectedScheme: environment.appScheme
    ) else {
      return
    }

    let didChangeContext = latestLaunchContext != context
    latestLaunchContext = context
    persistLaunchContext(context)
    runtimeErrorMessage = nil
    if didChangeContext {
      hasRecordedLaunch = false
    }

    switch authStatus {
    case .authenticated:
      subscribeToBootstrapIfPossible(force: didChangeContext)
    case .unauthenticated:
      state = .unauthenticated
    case .loading:
      state = .loadingAuth
    }
  }

  func retryBootstrap() {
    runtimeErrorMessage = nil
    switch authStatus {
    case .authenticated:
      subscribeToBootstrapIfPossible(force: true)
    case .unauthenticated:
      state = .unauthenticated
    case .loading:
      state = .loadingAuth
    }
  }

  func signOut() {
    runtimeErrorMessage = nil
    guard let convexClient else {
      state = .unauthenticated
      return
    }

    Task { @MainActor in
      await convexClient.logout()
      state = .unauthenticated
    }
  }

  private func startAuthObservation() {
    guard environment.isConfigured else {
      state = .failure(environment.configurationIssues.joined(separator: "\n"))
      return
    }

    guard let convexClient else {
      state = .failure("Convex client is not configured.")
      return
    }

    authSubscription = convexClient.authState
      .receive(on: DispatchQueue.main)
      .sink { [weak self] authState in
        guard let self else { return }
        switch authState {
        case .loading:
          self.authStatus = .loading
          self.runtimeErrorMessage = nil
          self.state = .loadingAuth
        case .unauthenticated:
          self.authStatus = .unauthenticated
          self.bootstrapSubscription?.cancel()
          self.bootstrapSubscription = nil
          self.activeSubscriptionContext = nil
          self.hasRecordedLaunch = false
          self.lastReadyBootstrap = nil
          self.runtimeErrorMessage = nil
          self.state = .unauthenticated
        case .authenticated:
          self.authStatus = .authenticated
          self.subscribeToBootstrapIfPossible()
        }
      }
  }

  private func subscribeToBootstrapIfPossible(force: Bool = false) {
    guard environment.isConfigured else {
      state = .failure(environment.configurationIssues.joined(separator: "\n"))
      return
    }

    guard let launchContext = latestLaunchContext else {
      state = .awaitingLaunchContext
      return
    }

    switch authStatus {
    case .loading:
      state = .loadingAuth
      return
    case .unauthenticated:
      state = .unauthenticated
      return
    case .authenticated:
      break
    }

    if force {
      bootstrapSubscription?.cancel()
      bootstrapSubscription = nil
      activeSubscriptionContext = nil
    } else if bootstrapSubscription != nil && activeSubscriptionContext == launchContext {
      return
    } else if bootstrapSubscription != nil && activeSubscriptionContext != launchContext {
      bootstrapSubscription?.cancel()
      bootstrapSubscription = nil
      activeSubscriptionContext = nil
      hasRecordedLaunch = false
    }

    guard let convexClient else {
      state = .failure("Convex client is not configured.")
      return
    }

    runtimeErrorMessage = nil
    state = .loadingSnapshot
    let args: [String: ConvexEncodable?] = [
      "familyId": launchContext.familyId,
      "childId": launchContext.childId,
      "platform": "ios",
      "channel": environment.releaseChannel,
    ]

    activeSubscriptionContext = launchContext
    bootstrapSubscription = convexClient
      .subscribe(to: "childApp:bootstrap", with: args, yielding: ChildBootstrapEnvelope.self)
      .receive(on: DispatchQueue.main)
      .sink(
        receiveCompletion: { [weak self] completion in
          guard let self else { return }
          if case .failure(let error) = completion {
            self.bootstrapSubscription = nil
            self.activeSubscriptionContext = nil
            if let bootstrap = self.lastReadyBootstrap {
              self.runtimeErrorMessage = error.localizedDescription
              UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
                code: "subscription_error",
                message: error.localizedDescription
              )
              self.state = .ready(bootstrap)
            } else {
              self.state = .failure(error.localizedDescription)
            }
          }
        },
        receiveValue: { [weak self] bootstrap in
          guard let self else { return }
          do {
            try self.bootstrapFileStore.write(bootstrap)
            self.lastReadyBootstrap = bootstrap
            UnityRuntimeLoader.shared.pushBootstrapIfRunning(bootstrap)
            self.runtimeErrorMessage = nil
            self.state = .ready(bootstrap)
            if !self.hasRecordedLaunch {
              self.hasRecordedLaunch = true
              Task { @MainActor in
                try? await convexClient.mutation(
                  "childApp:recordLaunch",
                  with: [
                    "familyId": bootstrap.launchContext.familyId,
                    "childId": bootstrap.launchContext.childId,
                  ]
                )
              }
            }
          } catch {
            self.state = .failure(error.localizedDescription)
          }
        }
      )
  }

  private func observeUnityEvents() {
    notificationObserver = NotificationCenter.default.addObserver(
      forName: UnityBridgeNotifications.didReceiveEvent,
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let self,
            let json = notification.userInfo?["json"] as? String,
            let data = json.data(using: .utf8) else {
        return
      }

      do {
        let event = try JSONDecoder().decode(UnityBridgeEvent.self, from: data)
        Task { @MainActor [weak self] in
          guard let self else { return }
          await self.handleUnityEvent(event)
        }
      } catch {
        Task { @MainActor [weak self] in
          let message = "Failed to decode Unity event: \(error.localizedDescription)"
          self?.runtimeErrorMessage = message
          UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
            code: "bridge_decode_error",
            message: message
          )
        }
      }
    }
  }

  private func handleUnityEvent(_ event: UnityBridgeEvent) async {
    guard let convexClient else {
      let message = "Convex client is not configured."
      runtimeErrorMessage = message
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "convex_unavailable",
        message: message
      )
      return
    }

    guard let launchContext = latestLaunchContext else {
      let message = "Missing active child launch context."
      runtimeErrorMessage = message
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "launch_context_missing",
        message: message
      )
      return
    }

    do {
      switch event {
      case .ready:
        runtimeErrorMessage = nil
        return
      case .refreshSnapshot:
        retryBootstrap()
      case .requestTicket(let payload):
        try await convexClient.mutation(
          "childApp:requestTicket",
          with: [
            "familyId": launchContext.familyId,
            "childId": launchContext.childId,
            "ticketDefinitionId": payload.ticketDefinitionId,
          ]
        )
      case .requestActionCredit(let payload):
        try await convexClient.mutation(
          "childApp:requestActionCredit",
          with: [
            "familyId": launchContext.familyId,
            "childId": launchContext.childId,
            "actionDefinitionId": payload.actionDefinitionId,
            "noteText": payload.noteText,
          ]
        )
      case .saveWorldState(let payload):
        try await convexClient.mutation(
          "childApp:saveWorldState",
          with: [
            "familyId": launchContext.familyId,
            "childId": launchContext.childId,
            "ownerScopeType": payload.ownerScopeType,
            "ownerScopeId": payload.ownerScopeId,
            "worldId": payload.worldId,
            "contentRevision": payload.contentRevision,
            "stateJson": payload.stateJson,
          ]
        )
      case .setWorldParameter(let payload):
        let rawValue = try JSONDecoder().decode(JSONValue.self, from: Data(payload.valueJson.utf8))
        guard let parameterValue = rawValue.convexScalarValue else {
          throw NSError(
            domain: "GrowKids",
            code: 400,
            userInfo: [NSLocalizedDescriptionKey: "World parameters must be a string, number, or boolean."]
          )
        }
        try await convexClient.mutation(
          "childApp:setWorldParameter",
          with: [
            "familyId": launchContext.familyId,
            "childId": launchContext.childId,
            "ownerScopeType": payload.ownerScopeType,
            "ownerScopeId": payload.ownerScopeId,
            "parameterKey": payload.parameterKey,
            "value": parameterValue,
          ]
        )
      }
      runtimeErrorMessage = nil
    } catch {
      runtimeErrorMessage = error.localizedDescription
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "mutation_error",
        message: error.localizedDescription
      )
      if lastReadyBootstrap != nil {
        subscribeToBootstrapIfPossible(force: true)
      }
    }
  }

  func clearRuntimeError() {
    runtimeErrorMessage = nil
  }

  private func loadPersistedLaunchContext() -> ChildLaunchContext? {
    guard let data = defaults.data(forKey: ChildLaunchContext.storageKey) else {
      return nil
    }
    return try? JSONDecoder().decode(ChildLaunchContext.self, from: data)
  }

  private func persistLaunchContext(_ context: ChildLaunchContext) {
    if let data = try? JSONEncoder().encode(context) {
      defaults.set(data, forKey: ChildLaunchContext.storageKey)
    }
  }
}

private extension JSONValue {
  var convexScalarValue: ConvexEncodable? {
    switch self {
    case .string(let value):
      return value
    case .number(let value):
      if value.rounded() == value {
        return Int(value)
      }
      return value
    case .bool(let value):
      return value
    case .null:
      return nil
    case .object, .array:
      return nil
    }
  }
}

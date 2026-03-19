import ClerkConvex
import ClerkKit
@preconcurrency import Combine
@preconcurrency import ConvexMobile
import Foundation
import OSLog

@MainActor
final class AppSessionStore: ObservableObject {
  private static let logger = Logger(subsystem: "com.confusionlab.grow.kids", category: "AppSessionStore")
  private typealias ConvexArgs = [String: ConvexEncodable?]

  private enum AuthStatus {
    case loading
    case unauthenticated
    case authenticated
  }

  enum State {
    case loadingAuth
    case unauthenticated
    case selectingChild(ChildSelectorEnvelope)
    case loadingSnapshot
    case ready(ChildBootstrapEnvelope)
    case failure(String)
  }

  @Published private(set) var state: State = .loadingAuth
  @Published private(set) var runtimeErrorMessage: String? {
    didSet {
      GrowKidsMenuBridgeStore.shared.updateRuntimeError(runtimeErrorMessage)
    }
  }

  private let environment: AppEnvironment
  private let bootstrapFileStore: BootstrapFileStore
  private let defaults: UserDefaults
  private let convexAuthProvider: GrowClerkConvexAuthProvider?
  private let convexClient: ConvexClientWithAuth<String>?
  private var authBootstrapTask: Task<Void, Never>?
  private var selectorLoadTask: Task<Void, Never>?
  private var authSubscription: AnyCancellable?
  private var bootstrapSubscription: AnyCancellable?
  private var webSocketStateSubscription: AnyCancellable?
  private var notificationObserver: NSObjectProtocol?
  private var authStatus: AuthStatus = .loading
  private var selectorEnvelope: ChildSelectorEnvelope?
  private var selectedChildContext: SelectedChildContext?
  private var activeSubscriptionContext: SelectedChildContext?
  private var hasRecordedLaunch = false
  private var lastReadyBootstrap: ChildBootstrapEnvelope?
  private var lastWebSocketStateDescription = "unknown"

  init(
    environment: AppEnvironment = .shared,
    bootstrapFileStore: BootstrapFileStore = BootstrapFileStore(),
    defaults: UserDefaults = .standard
  ) {
    self.environment = environment
    self.bootstrapFileStore = bootstrapFileStore
    self.defaults = defaults
    if let convexURL = try? environment.requireConvexURL() {
      let authProvider = GrowClerkConvexAuthProvider()
      let client = ConvexClientWithAuth(
        deploymentUrl: convexURL,
        authProvider: authProvider
      )
      authProvider.bind(client: client)
      convexAuthProvider = authProvider
      convexClient = client
    } else {
      convexAuthProvider = nil
      convexClient = nil
    }
    selectedChildContext = loadPersistedSelectedChildContext()
    GrowKidsMenuBridgeStore.shared.bind(sessionStore: self)
    log("init isConfigured=\(environment.isConfigured) selectedChild=\(selectedChildContext?.childId ?? "none")")
    observeUnityEvents()
    startAuthObservation()
  }

  func retryBootstrap() {
    runtimeErrorMessage = nil
    switch authStatus {
    case .authenticated:
      subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
    case .unauthenticated:
      state = .unauthenticated
    case .loading:
      state = .loadingAuth
    }
  }

  func refreshSnapshotFromMenu() {
    if lastReadyBootstrap != nil {
      subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
      return
    }

    retryBootstrap()
  }

  func requestTicketFromMenu(_ ticketDefinitionId: String) async {
    await requestTicket(ticketDefinitionId, fromUnity: false)
  }

  func requestActionCreditFromMenu(_ actionDefinitionId: String, noteText: String?) async {
    await requestActionCredit(actionDefinitionId, noteText: noteText, fromUnity: false)
  }

  func selectChild(_ childId: String) {
    guard let selectorEnvelope, let family = selectorEnvelope.family else {
      return
    }

    guard selectorEnvelope.children.contains(where: { $0.id == childId }) else {
      return
    }

    let context = SelectedChildContext(
      familyId: family.id,
      childId: childId
    )
    selectedChildContext = context
    persistSelectedChildContext(context)
    runtimeErrorMessage = nil
    hasRecordedLaunch = false
    subscribeToBootstrapIfPossible(force: true)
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

  private func updateLastReadyBootstrap(_ bootstrap: ChildBootstrapEnvelope?) {
    lastReadyBootstrap = bootstrap
    GrowKidsMenuBridgeStore.shared.updateBootstrap(bootstrap)
  }

  private func startAuthObservation() {
    guard environment.isConfigured else {
      log("startAuthObservation missing configuration: \(environment.configurationIssues.joined(separator: ", "))")
      state = .failure(environment.configurationIssues.joined(separator: "\n"))
      return
    }

    guard let convexClient else {
      log("startAuthObservation convexClient unavailable")
      state = .failure("Convex client is not configured.")
      return
    }

    bootstrapInitialAuthState()

    authSubscription = convexClient.authState
      .receive(on: DispatchQueue.main)
      .sink { [weak self] authState in
        guard let self else { return }
        self.log("convex authState -> \(self.describe(authState))")
        switch authState {
        case .loading:
          self.authStatus = .loading
          self.runtimeErrorMessage = nil
          self.state = .loadingAuth
        case .unauthenticated:
          if let session = Clerk.shared.session, session.status == .active {
            self.log("convex authState unauthenticated despite active Clerk session \(session.id); waiting for bootstrap fallback")
            self.authStatus = .loading
            self.state = .loadingAuth
            return
          }
          self.authBootstrapTask?.cancel()
          self.authBootstrapTask = nil
          self.selectorLoadTask?.cancel()
          self.selectorLoadTask = nil
          self.authStatus = .unauthenticated
          self.bootstrapSubscription?.cancel()
          self.bootstrapSubscription = nil
          self.selectorEnvelope = nil
          self.selectedChildContext = nil
          self.activeSubscriptionContext = nil
          self.hasRecordedLaunch = false
          self.updateLastReadyBootstrap(nil)
          self.runtimeErrorMessage = nil
          self.clearPersistedSelectedChildContext()
          self.state = .unauthenticated
        case .authenticated:
          self.authBootstrapTask?.cancel()
          self.authBootstrapTask = nil
          self.authStatus = .authenticated
          self.loadSelector()
        }
      }

    startClerkAuthBootstrapFallback()
    startWebSocketObservation(with: convexClient)
  }

  private func bootstrapInitialAuthState() {
    let clerkLoaded = Clerk.shared.isLoaded
    let activeSession = Clerk.shared.session?.status == .active
    log("bootstrapInitialAuthState clerkLoaded=\(clerkLoaded) activeSession=\(activeSession)")

    if activeSession {
      authStatus = .loading
      state = .loadingAuth
    } else {
      authStatus = .unauthenticated
      state = .unauthenticated
    }
  }

  private func startClerkAuthBootstrapFallback() {
    authBootstrapTask?.cancel()
    authBootstrapTask = Task { @MainActor [weak self] in
      guard let self else { return }

      for _ in 0..<50 {
        if Task.isCancelled {
          return
        }

        if Clerk.shared.isLoaded {
          break
        }

        try? await Task.sleep(for: .milliseconds(100))
      }

      guard !Task.isCancelled else {
        return
      }

      if !Clerk.shared.isLoaded {
        log("clerk bootstrap fallback timed out before Clerk loaded")
        if authStatus == .loading {
          authStatus = .unauthenticated
        }
        if case .loadingAuth = state {
          state = .unauthenticated
        }
        return
      }

      guard authStatus == .loading else {
        log("clerk bootstrap fallback skipped because authStatus=\(describe(authStatus))")
        return
      }

      guard case .loadingAuth = state else {
        log("clerk bootstrap fallback skipped because state=\(describe(state))")
        return
      }

      if let session = Clerk.shared.session, session.status == .active {
        log("clerk bootstrap fallback found active session \(session.id)")
        authStatus = .authenticated
        loadSelector()
      } else {
        log("clerk bootstrap fallback found no active session")
        authStatus = .unauthenticated
        state = .unauthenticated
      }
    }
  }

  private func loadSelector() {
    guard environment.isConfigured else {
      state = .failure(environment.configurationIssues.joined(separator: "\n"))
      return
    }

    guard let convexURL = try? environment.requireConvexURL() else {
      state = .failure("Convex deployment URL is not configured.")
      return
    }

    log("loadSelector via HTTP query")
    selectorLoadTask?.cancel()
    selectorLoadTask = Task { @MainActor [weak self] in
      guard let self else { return }

      do {
        let envelope = try await fetchSelectorEnvelope(convexURL: convexURL)
        guard !Task.isCancelled else { return }
        log("selector received family=\(envelope.family?.id ?? "none") children=\(envelope.children.count)")
        selectorEnvelope = envelope
        reconcileSelection(with: envelope)
      } catch {
        guard !Task.isCancelled else { return }
        let message = "Couldn't load child profiles. \(describeError(error))"
        log("selector load failed. \(message)")
        if let bootstrap = lastReadyBootstrap {
          runtimeErrorMessage = message
          UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
            code: "selector_load_error",
            message: message
          )
          state = .ready(bootstrap)
        } else {
          state = .failure(message)
        }
      }
    }
  }

  private func reconcileSelection(with envelope: ChildSelectorEnvelope) {
    log("reconcileSelection authenticated=\(envelope.authenticated) children=\(envelope.children.count)")
    guard envelope.authenticated else {
      state = .unauthenticated
      return
    }

    guard let family = envelope.family else {
      bootstrapSubscription?.cancel()
      bootstrapSubscription = nil
      activeSubscriptionContext = nil
      updateLastReadyBootstrap(nil)
      state = .failure("No family membership found for this account.")
      return
    }

    guard !envelope.children.isEmpty else {
      bootstrapSubscription?.cancel()
      bootstrapSubscription = nil
      activeSubscriptionContext = nil
      updateLastReadyBootstrap(nil)
      state = .failure("Add a child profile in the parent app before using Grow Kids.")
      return
    }

    let persistedSelection = selectedChildContext.flatMap { persisted -> SelectedChildContext? in
      guard persisted.familyId == family.id else {
        return nil
      }
      return envelope.children.contains(where: { $0.id == persisted.childId }) ? persisted : nil
    }

    if let persistedSelection {
      selectedChildContext = persistedSelection
      subscribeToBootstrapIfPossible()
      return
    }

    if selectedChildContext != nil {
      selectedChildContext = nil
      clearPersistedSelectedChildContext()
    }

    if envelope.children.count == 1, let child = envelope.children.first {
      let context = SelectedChildContext(familyId: family.id, childId: child.id)
      selectedChildContext = context
      persistSelectedChildContext(context)
      hasRecordedLaunch = false
      subscribeToBootstrapIfPossible(force: true)
      return
    }

    bootstrapSubscription?.cancel()
    bootstrapSubscription = nil
    activeSubscriptionContext = nil
    updateLastReadyBootstrap(nil)
    runtimeErrorMessage = nil
    state = .selectingChild(envelope)
  }

  private func subscribeToBootstrapIfPossible(
    force: Bool = false,
    preserveVisibleState: Bool = false
  ) {
    log("subscribeToBootstrapIfPossible force=\(force) preserveVisibleState=\(preserveVisibleState) authStatus=\(describe(authStatus)) selectedChild=\(selectedChildContext?.childId ?? "none")")
    guard environment.isConfigured else {
      state = .failure(environment.configurationIssues.joined(separator: "\n"))
      return
    }

    guard let selectedChildContext else {
      if let selectorEnvelope {
        state = .selectingChild(selectorEnvelope)
      } else {
        state = .loadingAuth
      }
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
    } else if bootstrapSubscription != nil && activeSubscriptionContext == selectedChildContext {
      return
    } else if bootstrapSubscription != nil && activeSubscriptionContext != selectedChildContext {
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
    if !(preserveVisibleState && lastReadyBootstrap != nil) {
      state = .loadingSnapshot
    }
    let args = convexArgs {
      setArg("familyId", value: selectedChildContext.familyId, in: &$0)
      setArg("childId", value: selectedChildContext.childId, in: &$0)
      setArg("platform", value: "ios", in: &$0)
      setArg("channel", value: environment.releaseChannel, in: &$0)
    }

    activeSubscriptionContext = selectedChildContext
    bootstrapSubscription = convexClient
      .subscribe(to: "childApp:bootstrap", with: args, yielding: ChildBootstrapEnvelope.self)
      .receive(on: DispatchQueue.main)
      .sink(
        receiveCompletion: { [weak self] completion in
          guard let self else { return }
          if case .failure(let error) = completion {
            let errorDescription = self.describeError(error)
            self.bootstrapSubscription = nil
            self.activeSubscriptionContext = nil
            if let bootstrap = self.lastReadyBootstrap {
              self.runtimeErrorMessage = errorDescription
              UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
                code: "subscription_error",
                message: errorDescription
              )
              self.state = .ready(bootstrap)
            } else {
              self.state = .failure(errorDescription)
            }
          }
        },
        receiveValue: { [weak self] bootstrap in
          guard let self else { return }
          do {
            try self.bootstrapFileStore.write(bootstrap)
            self.updateLastReadyBootstrap(bootstrap)
            UnityRuntimeLoader.shared.pushBootstrapIfRunning(bootstrap)
            self.runtimeErrorMessage = nil
            self.state = .ready(bootstrap)
            if !self.hasRecordedLaunch {
              self.hasRecordedLaunch = true
              Task { @MainActor in
                do {
                  _ = try await self.performAckMutation("childApp:recordLaunch") {
                    self.setArg("familyId", value: bootstrap.launchContext.familyId, in: &$0)
                    self.setArg("childId", value: bootstrap.launchContext.childId, in: &$0)
                  }
                } catch {
                  self.log("recordLaunch failed: \(self.describeError(error))")
                }
              }
            }
          } catch {
            self.state = .failure(self.describeError(error))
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

  private func requestTicket(_ ticketDefinitionId: String, fromUnity: Bool) async {
    guard let selectedChildContext else {
      let message = "No child is selected."
      runtimeErrorMessage = message
      if fromUnity {
        UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
          code: "child_selection_missing",
          message: message
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "ticket",
        success: false,
        message: message
      )
      return
    }

    do {
      _ = try await performAckMutation("childApp:requestTicket") {
        setArg("familyId", value: selectedChildContext.familyId, in: &$0)
        setArg("childId", value: selectedChildContext.childId, in: &$0)
        setArg("ticketDefinitionId", value: ticketDefinitionId, in: &$0)
      }
      runtimeErrorMessage = nil
      if fromUnity {
        UnityRuntimeLoader.shared.pushRequestResultIfRunning(
          requestKind: "ticket",
          success: true,
          message: nil
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "ticket",
        success: true,
        message: nil
      )
      subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
    } catch {
      let errorDescription = describeError(error)
      log("ticket request error: \(errorDescription)")
      runtimeErrorMessage = errorDescription
      if fromUnity {
        UnityRuntimeLoader.shared.pushRequestResultIfRunning(
          requestKind: "ticket",
          success: false,
          message: errorDescription
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "ticket",
        success: false,
        message: errorDescription
      )
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "mutation_error",
        message: errorDescription
      )
      if lastReadyBootstrap != nil {
        subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
      }
    }
  }

  private func requestActionCredit(
    _ actionDefinitionId: String,
    noteText: String?,
    fromUnity: Bool
  ) async {
    guard let selectedChildContext else {
      let message = "No child is selected."
      runtimeErrorMessage = message
      if fromUnity {
        UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
          code: "child_selection_missing",
          message: message
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "action",
        success: false,
        message: message
      )
      return
    }

    do {
      _ = try await performAckMutation("childApp:requestActionCredit") {
        setArg("familyId", value: selectedChildContext.familyId, in: &$0)
        setArg("childId", value: selectedChildContext.childId, in: &$0)
        setArg("actionDefinitionId", value: actionDefinitionId, in: &$0)
        setOptionalStringArg("noteText", value: noteText, trimWhitespace: true, in: &$0)
      }
      runtimeErrorMessage = nil
      if fromUnity {
        UnityRuntimeLoader.shared.pushRequestResultIfRunning(
          requestKind: "action",
          success: true,
          message: nil
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "action",
        success: true,
        message: nil
      )
      subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
    } catch {
      let errorDescription = describeError(error)
      log("action request error: \(errorDescription)")
      runtimeErrorMessage = errorDescription
      if fromUnity {
        UnityRuntimeLoader.shared.pushRequestResultIfRunning(
          requestKind: "action",
          success: false,
          message: errorDescription
        )
      }
      GrowKidsMenuBridgeStore.shared.publishRequestResult(
        requestKind: "action",
        success: false,
        message: errorDescription
      )
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "mutation_error",
        message: errorDescription
      )
      if lastReadyBootstrap != nil {
        subscribeToBootstrapIfPossible(force: true, preserveVisibleState: true)
      }
    }
  }

  private func handleUnityEvent(_ event: UnityBridgeEvent) async {
    if case .openMenu = event {
      ChildPresentationStore.shared.openMenu()
      runtimeErrorMessage = nil
      return
    }

    guard let convexClient else {
      let message = "Convex client is not configured."
      runtimeErrorMessage = message
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "convex_unavailable",
        message: message
      )
      return
    }

    guard let selectedChildContext else {
      let message = "No child is selected."
      runtimeErrorMessage = message
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "child_selection_missing",
        message: message
      )
      return
    }

    do {
      switch event {
      case .ready:
        UnityRuntimeLoader.shared.markMessageBridgeReady()
        if let bootstrap = lastReadyBootstrap {
          UnityRuntimeLoader.shared.pushBootstrapIfRunning(bootstrap)
        }
        runtimeErrorMessage = nil
        return
      case .openMenu:
        return
      case .refreshSnapshot:
        retryBootstrap()
      case .requestTicket(let payload):
        await requestTicket(payload.ticketDefinitionId, fromUnity: true)
      case .requestActionCredit(let payload):
        await requestActionCredit(
          payload.actionDefinitionId,
          noteText: payload.noteText,
          fromUnity: true
        )
      case .generateAiBeatLine(let payload):
        let line: String? = try await convexClient.action(
          "characterNode:generateAiBeatLine",
          with: [
            "familyId": selectedChildContext.familyId,
            "prompt": payload.prompt,
            "context": payload.context.convexDictionary,
          ]
        )
        UnityRuntimeLoader.shared.pushAiLineResultIfRunning(
          requestId: payload.requestId,
          success: true,
          line: line,
          error: nil
        )
      }
      runtimeErrorMessage = nil
    } catch {
      let errorDescription = describeError(error)
      log("unity event error: \(errorDescription)")
      runtimeErrorMessage = errorDescription
      switch event {
      case .requestTicket:
        break
      case .requestActionCredit:
        break
      case .generateAiBeatLine(let payload):
        UnityRuntimeLoader.shared.pushAiLineResultIfRunning(
          requestId: payload.requestId,
          success: false,
          line: nil,
          error: errorDescription
        )
      case .ready, .refreshSnapshot, .openMenu:
        break
      }
      UnityRuntimeLoader.shared.pushRuntimeErrorIfRunning(
        code: "mutation_error",
        message: errorDescription
      )
      if lastReadyBootstrap != nil {
        subscribeToBootstrapIfPossible(force: true)
      }
    }
  }

  func clearRuntimeError() {
    runtimeErrorMessage = nil
  }

  private func performAckMutation(
    _ name: String,
    buildArgs: (inout ConvexArgs) -> Void = { _ in }
  ) async throws -> ConvexMutationAck {
    guard let convexClient else {
      throw NSError(
        domain: "GrowKids",
        code: 6,
        userInfo: [NSLocalizedDescriptionKey: "Convex client is not configured."]
      )
    }

    var args: ConvexArgs = [:]
    buildArgs(&args)
    let ack: ConvexMutationAck = try await convexClient.mutation(name, with: args)
    return ack
  }

  private func convexArgs(_ build: (inout ConvexArgs) -> Void) -> ConvexArgs {
    var args: ConvexArgs = [:]
    build(&args)
    return args
  }

  private func setArg<Value: ConvexEncodable>(_ key: String, value: Value, in args: inout ConvexArgs) {
    args[key] = value
  }

  private func setOptionalArg<Value: ConvexEncodable>(_ key: String, value: Value?, in args: inout ConvexArgs) {
    guard let value else {
      return
    }
    args[key] = value
  }

  private func setOptionalStringArg(
    _ key: String,
    value: String?,
    trimWhitespace: Bool = false,
    in args: inout ConvexArgs
  ) {
    guard let value else {
      return
    }

    let normalized = trimWhitespace ? value.trimmingCharacters(in: .whitespacesAndNewlines) : value
    guard !normalized.isEmpty else {
      return
    }

    setOptionalArg(key, value: normalized, in: &args)
  }

  private func loadPersistedSelectedChildContext() -> SelectedChildContext? {
    guard let data = defaults.data(forKey: SelectedChildContext.storageKey) else {
      return nil
    }
    return try? JSONDecoder().decode(SelectedChildContext.self, from: data)
  }

  private func persistSelectedChildContext(_ context: SelectedChildContext) {
    if let data = try? JSONEncoder().encode(context) {
      defaults.set(data, forKey: SelectedChildContext.storageKey)
    }
  }

  private func clearPersistedSelectedChildContext() {
    defaults.removeObject(forKey: SelectedChildContext.storageKey)
  }

  private func fetchSelectorEnvelope(convexURL: String) async throws -> ChildSelectorEnvelope {
    guard let session = Clerk.shared.session, session.status == .active else {
      throw NSError(domain: "GrowKids", code: 1, userInfo: [NSLocalizedDescriptionKey: "No active Clerk session."])
    }

    guard let token = try await session.getToken(.init(template: "convex", skipCache: true)) else {
      throw NSError(domain: "GrowKids", code: 2, userInfo: [NSLocalizedDescriptionKey: "Couldn't get a Clerk session token."])
    }
    logTokenClaims(token, source: "selector")

    guard let url = URL(string: "\(convexURL)/api/query") else {
      throw NSError(domain: "GrowKids", code: 3, userInfo: [NSLocalizedDescriptionKey: "Convex URL is invalid."])
    }

    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.addValue("application/json", forHTTPHeaderField: "Content-Type")
    request.addValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.httpBody = try JSONEncoder().encode(
      ConvexHttpRequest(path: "childApp:selector", args: EmptyArgs(), format: "json")
    )
    log("selector HTTP request -> \(url.absoluteString)")

    let (data, response) = try await URLSession.shared.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw NSError(domain: "GrowKids", code: 4, userInfo: [NSLocalizedDescriptionKey: "Convex response was not HTTP."])
    }
    log("selector HTTP response status=\(httpResponse.statusCode)")

    if !(200...299).contains(httpResponse.statusCode) {
      let body = String(data: data, encoding: .utf8) ?? "Unknown response"
      throw NSError(
        domain: "GrowKids",
        code: httpResponse.statusCode,
        userInfo: [NSLocalizedDescriptionKey: "Convex selector request failed: \(body)"]
      )
    }

    do {
      let decoded = try JSONDecoder().decode(ConvexHttpResponse<ChildSelectorEnvelope>.self, from: data)
      if decoded.status == "success", let value = decoded.value {
        return value
      }

      let logSummary = decoded.logLines.joined(separator: " | ")
      let message = decoded.errorMessage ?? "Unknown Convex selector error."
      throw NSError(
        domain: "GrowKids",
        code: 5,
        userInfo: [NSLocalizedDescriptionKey: logSummary.isEmpty ? message : "\(message) Logs: \(logSummary)"]
      )
    } catch {
      let body = String(data: data, encoding: .utf8) ?? "<non-utf8 response>"
      log("selector HTTP decode failed error=\(describeDecodingError(error)) body=\(body)")
      throw error
    }
  }

  private func startWebSocketObservation(with convexClient: ConvexClientWithAuth<String>) {
    webSocketStateSubscription?.cancel()
    webSocketStateSubscription = convexClient.watchWebSocketState()
      .receive(on: DispatchQueue.main)
      .sink { [weak self] state in
        guard let self else { return }
        let description = String(describing: state)
        lastWebSocketStateDescription = description
        log("convex websocket -> \(description)")
      }
  }

  private func log(_ message: String) {
    Self.logger.info("\(message)")
    print("[GrowKids][AppSessionStore] \(message)")
  }

  private func describeDecodingError(_ error: Error) -> String {
    if let decodingError = error as? DecodingError {
      switch decodingError {
      case .typeMismatch(let type, let context):
        return "typeMismatch(\(type), path=\(codingPathDescription(context.codingPath)), debug=\(context.debugDescription))"
      case .valueNotFound(let type, let context):
        return "valueNotFound(\(type), path=\(codingPathDescription(context.codingPath)), debug=\(context.debugDescription))"
      case .keyNotFound(let key, let context):
        return "keyNotFound(\(key.stringValue), path=\(codingPathDescription(context.codingPath)), debug=\(context.debugDescription))"
      case .dataCorrupted(let context):
        return "dataCorrupted(path=\(codingPathDescription(context.codingPath)), debug=\(context.debugDescription))"
      @unknown default:
        return String(reflecting: decodingError)
      }
    }

    return String(reflecting: error)
  }

  private func describeError(_ error: Error) -> String {
    let detailed = String(reflecting: error)
    let localized = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)

    if localized.isEmpty {
      return detailed
    }

    if detailed.contains(localized) {
      return detailed
    }

    return "\(localized) [\(detailed)]"
  }

  private func codingPathDescription(_ codingPath: [any CodingKey]) -> String {
    if codingPath.isEmpty {
      return "<root>"
    }

    return codingPath
      .map { key in
        if let intValue = key.intValue {
          return "[\(intValue)]"
        }
        return key.stringValue
      }
      .joined(separator: ".")
  }

  private func logTokenClaims(_ token: String, source: String) {
    let segments = token.split(separator: ".")
    guard segments.count >= 2 else {
      log("\(source) token claims unavailable")
      return
    }

    var payload = String(segments[1])
      .replacingOccurrences(of: "-", with: "+")
      .replacingOccurrences(of: "_", with: "/")

    let remainder = payload.count % 4
    if remainder != 0 {
      payload.append(String(repeating: "=", count: 4 - remainder))
    }

    guard let data = Data(base64Encoded: payload),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      log("\(source) token claims decode failed")
      return
    }

    let issuer = json["iss"] as? String ?? "missing"
    let audienceDescription: String
    if let audience = json["aud"] as? String {
      audienceDescription = audience
    } else if let audiences = json["aud"] as? [String] {
      audienceDescription = audiences.joined(separator: ",")
    } else {
      audienceDescription = "missing"
    }
    let azp = json["azp"] as? String ?? "missing"
    log("\(source) token claims iss=\(issuer) aud=\(audienceDescription) azp=\(azp)")
  }

  private func describe(_ authState: AuthState<String>) -> String {
    switch authState {
    case .loading:
      return "loading"
    case .unauthenticated:
      return "unauthenticated"
    case .authenticated:
      return "authenticated"
    }
  }

  private func describe(_ status: AuthStatus) -> String {
    switch status {
    case .loading:
      return "loading"
    case .unauthenticated:
      return "unauthenticated"
    case .authenticated:
      return "authenticated"
    }
  }

  private func describe(_ state: State) -> String {
    switch state {
    case .loadingAuth:
      return "loadingAuth"
    case .unauthenticated:
      return "unauthenticated"
    case .selectingChild:
      return "selectingChild"
    case .loadingSnapshot:
      return "loadingSnapshot"
    case .ready:
      return "ready"
    case .failure:
      return "failure"
    }
  }
}

private struct EmptyArgs: Codable {}

private struct ConvexHttpRequest<Args: Encodable>: Encodable {
  let path: String
  let args: Args
  let format: String
}

private struct ConvexHttpResponse<Value: Decodable>: Decodable {
  let status: String
  let value: Value?
  let errorMessage: String?
  let logLines: [String]

  private enum CodingKeys: String, CodingKey {
    case status
    case value
    case errorMessage
    case logLines
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    status = try container.decode(String.self, forKey: .status)
    value = try container.decodeIfPresent(Value.self, forKey: .value)
    errorMessage = try container.decodeIfPresent(String.self, forKey: .errorMessage)
    logLines = try container.decodeIfPresent([String].self, forKey: .logLines) ?? []
  }
}

private struct ConvexMutationAck: Decodable {
  let ok: Bool?
  let occurredAt: String?
}

@MainActor
private final class GrowClerkConvexAuthProvider: AuthProvider {
  typealias T = String

  private let tokenTemplate = "convex"
  private var onIdToken: (@Sendable (String?) -> Void)?
  private var tokenRefreshListenerTask: Task<Void, Never>?
  private var sessionSyncTask: Task<Void, Never>?
  private weak var client: ConvexClientWithAuth<String>?

  func bind(client: ConvexClientWithAuth<String>) {
    self.client = client
    startSessionSync()
  }

  func login(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> String {
    try await authenticate(onIdToken: onIdToken)
  }

  func loginFromCache(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> String {
    try await authenticate(onIdToken: onIdToken)
  }

  func logout() async throws {
    tokenRefreshListenerTask?.cancel()
    tokenRefreshListenerTask = nil
    onIdToken = nil
    try await Clerk.shared.auth.signOut()
  }

  nonisolated func extractIdToken(from authResult: String) -> String {
    authResult
  }

  private func authenticate(onIdToken: @Sendable @escaping (String?) -> Void) async throws -> String {
    self.onIdToken = onIdToken
    let token = try await fetchToken()
    setupTokenRefreshListener()
    return token
  }

  private func fetchToken() async throws -> String {
    guard Clerk.shared.isLoaded else {
      throw ClerkConvexAuthError.clerkNotLoaded
    }

    guard let session = Clerk.shared.session, session.status == .active else {
      throw ClerkConvexAuthError.noActiveSession
    }

    guard let token = try await session.getToken(.init(template: tokenTemplate, skipCache: true)) else {
      throw ClerkConvexAuthError.tokenRetrievalFailed("Token returned nil")
    }

    return token
  }

  private func setupTokenRefreshListener() {
    tokenRefreshListenerTask?.cancel()

    tokenRefreshListenerTask = Task { [weak self] in
      guard let self else { return }

      for await event in Clerk.shared.auth.events {
        guard !Task.isCancelled else { break }

        switch event {
        case .tokenRefreshed:
          if let token = try? await self.fetchToken() {
            onIdToken?(token)
          }
        default:
          break
        }
      }
    }
  }

  private func startSessionSync() {
    sessionSyncTask?.cancel()

    sessionSyncTask = Task { @MainActor [weak self] in
      guard let self else { return }

      await syncSession(newSession: Clerk.shared.session)

      for await event in Clerk.shared.auth.events {
        guard !Task.isCancelled else { break }

        switch event {
        case .sessionChanged(let oldSession, let newSession):
          await syncSession(oldSession: oldSession, newSession: newSession)
        default:
          break
        }
      }
    }
  }

  private func syncSession(oldSession: Session? = nil, newSession: Session?) async {
    guard let client else { return }

    if shouldLogin(oldSession: oldSession, newSession: newSession) {
      _ = await client.loginFromCache()
    } else if shouldLogout(oldSession: oldSession, newSession: newSession) {
      await client.logout()
    }
  }

  private func shouldLogin(oldSession: Session?, newSession: Session?) -> Bool {
    newSession?.status == .active &&
    (oldSession?.status != .active || oldSession?.id != newSession?.id)
  }

  private func shouldLogout(oldSession: Session?, newSession: Session?) -> Bool {
    oldSession?.id != nil && newSession == nil
  }
}

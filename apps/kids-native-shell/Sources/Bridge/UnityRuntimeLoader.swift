import Foundation
import MachO
import UIKit

@_silgen_name("GrowKidsGetExecuteHeader")
private func GrowKidsGetExecuteHeader() -> UnsafePointer<mach_header_64>

enum UnityRuntimeLoaderError: LocalizedError {
  case runtimeMissing(String)
  case runtimeDataMissing(String)
  case runtimeBundleMissing(String)
  case principalClassMissing
  case selectorMissing(String)

  var errorDescription: String? {
    switch self {
    case .runtimeMissing(let path):
      return "Unity runtime is not embedded yet. Expected framework at \(path)."
    case .runtimeDataMissing(let path):
      return "Unity data is not embedded yet. Expected Data folder at \(path)."
    case .runtimeBundleMissing(let path):
      return "Failed to load Unity framework bundle at \(path)."
    case .principalClassMissing:
      return "Unity framework principal class is missing."
    case .selectorMissing(let selector):
      return "Unity framework selector not found: \(selector)."
    }
  }
}

@MainActor
final class UnityRuntimeLoader: ObservableObject {
  static let shared = UnityRuntimeLoader()

  private var unityFramework: NSObject?
  private var isUnityMessageBridgeReady = false
  private var pendingCommands: [AnyEncodableUnityBridgeCommandEnvelope] = []

  var expectedFrameworkPath: String {
    "\(Bundle.main.bundlePath)/Frameworks/UnityFramework.framework"
  }

  var expectedDataPath: String {
    "\(Bundle.main.bundlePath)/Data"
  }

  var isEmbeddedRuntimeAvailable: Bool {
    FileManager.default.fileExists(atPath: expectedFrameworkPath) &&
      FileManager.default.fileExists(atPath: expectedDataPath)
  }

  var isRuntimeRunning: Bool {
    unityFramework != nil
  }

  func launchIfAvailable() throws {
    if let unityFramework {
      try showUnityWindow(unityFramework)
      return
    }

    guard isEmbeddedRuntimeAvailable else {
      if !FileManager.default.fileExists(atPath: expectedFrameworkPath) {
        throw UnityRuntimeLoaderError.runtimeMissing(expectedFrameworkPath)
      }
      throw UnityRuntimeLoaderError.runtimeDataMissing(expectedDataPath)
    }

    guard let bundle = Bundle(path: expectedFrameworkPath) else {
      throw UnityRuntimeLoaderError.runtimeBundleMissing(expectedFrameworkPath)
    }

    if !bundle.isLoaded {
      guard bundle.load() else {
        throw UnityRuntimeLoaderError.runtimeBundleMissing(expectedFrameworkPath)
      }
    }

    guard let principalClass = bundle.principalClass as? NSObject.Type else {
      throw UnityRuntimeLoaderError.principalClassMissing
    }

    let unityFramework = try loadUnityFramework(from: principalClass)
    try prepareEmbeddedRuntime(on: unityFramework)
    try runEmbedded(on: unityFramework)
    try showUnityWindow(unityFramework)
    self.unityFramework = unityFramework
    self.isUnityMessageBridgeReady = false
    self.pendingCommands.removeAll(keepingCapacity: true)
  }

  func pauseIfRunning(_ paused: Bool) {
    guard let unityFramework else {
      return
    }

    let selector = NSSelectorFromString("pause:")
    guard unityFramework.responds(to: selector), let method = unityFramework.method(for: selector) else {
      return
    }

    typealias Function = @convention(c) (AnyObject, Selector, Bool) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    implementation(unityFramework, selector, paused)
  }

  func hideUnityWindowIfRunning() {
    guard let appController = appControllerIfAvailable() else {
      return
    }

    (appController.value(forKey: "window") as? UIWindow)?.isHidden = true
  }

  func showUnityWindowIfRunning() {
    guard let unityFramework else {
      return
    }

    (appControllerIfAvailable()?.value(forKey: "window") as? UIWindow)?.isHidden = false
    try? showUnityWindow(unityFramework)
  }

  func pushBootstrapIfRunning(_ bootstrap: ChildBootstrapEnvelope) {
    sendCommandIfRunning(UnityBridgeCommandEnvelope(kind: "bootstrap", payload: bootstrap))
  }

  func pushRuntimeErrorIfRunning(code: String, message: String) {
    sendCommandIfRunning(
      UnityBridgeCommandEnvelope(
        kind: "error",
        payload: UnityBridgeErrorPayload(code: code, message: message)
      )
    )
  }

  func pushRequestResultIfRunning(requestKind: String, success: Bool, message: String?) {
    sendCommandIfRunning(
      UnityBridgeCommandEnvelope(
        kind: "request_result",
        payload: UnityBridgeRequestResultPayload(
          requestKind: requestKind,
          success: success,
          message: message
        )
      )
    )
  }

  func pushAiLineResultIfRunning(requestId: String, success: Bool, line: String?, error: String?) {
    sendCommandIfRunning(
      UnityBridgeCommandEnvelope(
        kind: "ai_line_result",
        payload: UnityBridgeAiLineResultPayload(
          requestId: requestId,
          success: success,
          line: line,
          error: error
        )
      )
    )
  }

  func markMessageBridgeReady() {
    guard unityFramework != nil else {
      return
    }

    isUnityMessageBridgeReady = true
    flushPendingCommandsIfPossible()
  }

  private func loadUnityFramework(from principalClass: NSObject.Type) throws -> NSObject {
    let selector = NSSelectorFromString("getInstance")
    guard principalClass.responds(to: selector), let method = principalClass.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("getInstance")
    }

    typealias Function = @convention(c) (AnyClass, Selector) -> NSObject
    let implementation = unsafeBitCast(method, to: Function.self)
    return implementation(principalClass, selector)
  }

  private func prepareEmbeddedRuntime(on framework: NSObject) throws {
    try setDataBundleId(on: framework)
    try setExecuteHeaderIfNeeded(on: framework)
  }

  private func runEmbedded(on framework: NSObject) throws {
    let selector = NSSelectorFromString("runEmbeddedWithArgc:argv:appLaunchOpts:")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("runEmbeddedWithArgc:argv:appLaunchOpts:")
    }

    typealias Function = @convention(c) (
      AnyObject,
      Selector,
      Int32,
      UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?,
      NSDictionary?
    ) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    implementation(framework, selector, Int32(CommandLine.argc), CommandLine.unsafeArgv, nil)
  }

  private func setDataBundleId(on framework: NSObject) throws {
    guard let bundleId = Bundle.main.bundleIdentifier else {
      return
    }

    let selector = NSSelectorFromString("setDataBundleId:")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("setDataBundleId:")
    }

    typealias Function = @convention(c) (AnyObject, Selector, UnsafePointer<CChar>?) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    bundleId.withCString { value in
      implementation(framework, selector, value)
    }
  }

  private func setExecuteHeaderIfNeeded(on framework: NSObject) throws {
    if try hasAppController(framework) {
      return
    }

    let selector = NSSelectorFromString("setExecuteHeader:")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("setExecuteHeader:")
    }

    typealias Function = @convention(c) (AnyObject, Selector, UnsafePointer<mach_header_64>) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    implementation(framework, selector, GrowKidsGetExecuteHeader())
  }

  private func hasAppController(_ framework: NSObject) throws -> Bool {
    let selector = NSSelectorFromString("appController")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("appController")
    }

    typealias Function = @convention(c) (AnyObject, Selector) -> NSObject?
    let implementation = unsafeBitCast(method, to: Function.self)
    return implementation(framework, selector) != nil
  }

  private func appControllerIfAvailable() -> NSObject? {
    guard let unityFramework else {
      return nil
    }

    let selector = NSSelectorFromString("appController")
    guard unityFramework.responds(to: selector), let method = unityFramework.method(for: selector) else {
      return nil
    }

    typealias Function = @convention(c) (AnyObject, Selector) -> NSObject?
    let implementation = unsafeBitCast(method, to: Function.self)
    return implementation(unityFramework, selector)
  }

  private func showUnityWindow(_ framework: NSObject) throws {
    let selector = NSSelectorFromString("showUnityWindow")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("showUnityWindow")
    }

    typealias Function = @convention(c) (AnyObject, Selector) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    implementation(framework, selector)
  }

  private func sendCommandIfRunning<Payload: Encodable>(
    _ command: UnityBridgeCommandEnvelope<Payload>,
    gameObjectName: String = "GrowNativeCommandReceiver",
    methodName: String = "ReceiveNativeCommand"
  ) {
    let erasedCommand = AnyEncodableUnityBridgeCommandEnvelope(command)

    guard unityFramework != nil else {
      return
    }

    guard isUnityMessageBridgeReady else {
      pendingCommands.append(erasedCommand)
      return
    }

    sendEncodedCommandIfRunning(
      erasedCommand,
      gameObjectName: gameObjectName,
      methodName: methodName
    )
  }

  private func flushPendingCommandsIfPossible(
    gameObjectName: String = "GrowNativeCommandReceiver",
    methodName: String = "ReceiveNativeCommand"
  ) {
    guard unityFramework != nil, isUnityMessageBridgeReady, !pendingCommands.isEmpty else {
      return
    }

    let commands = pendingCommands
    pendingCommands.removeAll(keepingCapacity: true)
    for command in commands {
      sendEncodedCommandIfRunning(
        command,
        gameObjectName: gameObjectName,
        methodName: methodName
      )
    }
  }

  private func sendEncodedCommandIfRunning(
    _ command: AnyEncodableUnityBridgeCommandEnvelope,
    gameObjectName: String,
    methodName: String
  ) {
    guard let unityFramework else {
      return
    }

    let encoder = JSONEncoder()
    guard
      let data = try? encoder.encode(command),
      let json = String(data: data, encoding: .utf8)
    else {
      return
    }

    let selector = NSSelectorFromString("sendMessageToGOWithName:functionName:message:")
    guard unityFramework.responds(to: selector), let method = unityFramework.method(for: selector) else {
      return
    }

    typealias Function = @convention(c) (
      AnyObject,
      Selector,
      UnsafePointer<CChar>?,
      UnsafePointer<CChar>?,
      UnsafePointer<CChar>?
    ) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    gameObjectName.withCString { gameObjectNameValue in
      methodName.withCString { methodNameValue in
        json.withCString { jsonValue in
          implementation(unityFramework, selector, gameObjectNameValue, methodNameValue, jsonValue)
        }
      }
    }
  }
}

private struct UnityBridgeCommandEnvelope<Payload: Encodable>: Encodable {
  let kind: String
  let payload: Payload
}

private struct AnyEncodableUnityBridgeCommandEnvelope: Encodable {
  private let encodeClosure: (Encoder) throws -> Void

  init<Payload>(_ command: UnityBridgeCommandEnvelope<Payload>) where Payload: Encodable {
    encodeClosure = { encoder in
      try command.encode(to: encoder)
    }
  }

  func encode(to encoder: Encoder) throws {
    try encodeClosure(encoder)
  }
}

private struct UnityBridgeErrorPayload: Encodable {
  let code: String
  let message: String
}

private struct UnityBridgeRequestResultPayload: Encodable {
  let requestKind: String
  let success: Bool
  let message: String?
}

private struct UnityBridgeAiLineResultPayload: Encodable {
  let requestId: String
  let success: Bool
  let line: String?
  let error: String?
}

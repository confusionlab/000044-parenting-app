import Foundation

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
  private var unityFramework: NSObject?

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
      bundle.load()
    }

    guard let principalClass = bundle.principalClass as? NSObject.Type else {
      throw UnityRuntimeLoaderError.principalClassMissing
    }

    let unityFramework = try loadUnityFramework(from: principalClass)
    try runEmbedded(on: unityFramework)
    try showUnityWindow(unityFramework)
    self.unityFramework = unityFramework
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

  private func showUnityWindow(_ framework: NSObject) throws {
    let selector = NSSelectorFromString("showUnityWindow")
    guard framework.responds(to: selector), let method = framework.method(for: selector) else {
      throw UnityRuntimeLoaderError.selectorMissing("showUnityWindow")
    }

    typealias Function = @convention(c) (AnyObject, Selector) -> Void
    let implementation = unsafeBitCast(method, to: Function.self)
    implementation(framework, selector)
  }
}

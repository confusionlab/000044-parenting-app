import Foundation

@MainActor
final class ChildPresentationStore: ObservableObject {
  enum Mode: Equatable {
    case world
    case menu
  }

  static let shared = ChildPresentationStore()

  @Published private(set) var mode: Mode = .world

  private let unityRuntimeLoader: UnityRuntimeLoader

  init(unityRuntimeLoader: UnityRuntimeLoader = .shared) {
    self.unityRuntimeLoader = unityRuntimeLoader
  }

  func openMenu() {
    guard mode != .menu else {
      return
    }

    unityRuntimeLoader.pauseIfRunning(true)
    unityRuntimeLoader.hideUnityWindowIfRunning()
    HostWindowStore.shared.window?.makeKeyAndVisible()
    mode = .menu
  }

  func closeMenu() {
    guard mode != .world else {
      return
    }

    mode = .world
    unityRuntimeLoader.showUnityWindowIfRunning()
    unityRuntimeLoader.pauseIfRunning(false)
  }
}

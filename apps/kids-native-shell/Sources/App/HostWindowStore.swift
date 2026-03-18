import SwiftUI
import UIKit

@MainActor
final class HostWindowStore: ObservableObject {
  static let shared = HostWindowStore()

  weak var window: UIWindow?
}

struct WindowCaptureView: UIViewRepresentable {
  func makeUIView(context: Context) -> WindowCaptureProbeView {
    WindowCaptureProbeView()
  }

  func updateUIView(_ uiView: WindowCaptureProbeView, context: Context) {
  }
}

final class WindowCaptureProbeView: UIView {
  override func didMoveToWindow() {
    super.didMoveToWindow()
    Task { @MainActor in
      HostWindowStore.shared.window = window
    }
  }
}

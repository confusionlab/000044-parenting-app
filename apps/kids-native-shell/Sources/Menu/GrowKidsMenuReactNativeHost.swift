import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import SwiftUI
import UIKit

@MainActor
final class GrowKidsMenuReactNativeRuntime {
  static let shared = GrowKidsMenuReactNativeRuntime()

  private let factoryDelegate = GrowKidsMenuReactNativeFactoryDelegate()
  private lazy var reactNativeFactory: RCTReactNativeFactory = {
    factoryDelegate.dependencyProvider = RCTAppDependencyProvider()
    return RCTReactNativeFactory(delegate: factoryDelegate)
  }()

  func makeViewController() -> UIViewController {
    let controller = UIViewController()
    controller.view.backgroundColor = UIColor.clear
    controller.view = reactNativeFactory.rootViewFactory.view(
      withModuleName: "GrowKidsMenu",
      initialProperties: GrowKidsMenuBridgeStore.shared.currentInitialProperties() as? [AnyHashable: Any]
    )
    controller.view.backgroundColor = UIColor.clear
    return controller
  }
}

final class GrowKidsMenuReactNativeFactoryDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}

struct GrowKidsMenuReactNativeView: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> UIViewController {
    GrowKidsMenuReactNativeRuntime.shared.makeViewController()
  }

  func updateUIViewController(_ uiViewController: UIViewController, context: Context) {
  }
}

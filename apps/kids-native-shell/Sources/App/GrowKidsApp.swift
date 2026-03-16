import ClerkKit
import ClerkKitUI
import SwiftUI

@main
struct GrowKidsApp: App {
  private let isClerkConfigured: Bool

  init() {
    if let publishableKey = try? AppEnvironment.shared.requireClerkPublishableKey() {
      isClerkConfigured = true
      Clerk.configure(
        publishableKey: publishableKey,
        options: .init(
          redirectConfig: .init(
            redirectUrl: AppEnvironment.shared.clerkRedirectURL,
            callbackUrlScheme: AppEnvironment.shared.appScheme
          )
        )
      )
    } else {
      isClerkConfigured = false
    }
  }

  var body: some Scene {
    WindowGroup {
      configuredRootView
    }
  }

  @ViewBuilder
  private var configuredRootView: some View {
    if isClerkConfigured {
      RootView()
        .prefetchClerkImages()
        .environment(Clerk.shared)
    } else {
      RootView()
    }
  }
}

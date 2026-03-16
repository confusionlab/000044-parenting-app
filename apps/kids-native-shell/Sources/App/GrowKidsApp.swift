import ClerkKit
import ClerkKitUI
import SwiftUI

@main
struct GrowKidsApp: App {
  init() {
    if let publishableKey = try? AppEnvironment.shared.requireClerkPublishableKey() {
      Clerk.configure(
        publishableKey: publishableKey,
        options: .init(
          redirectConfig: .init(
            redirectUrl: AppEnvironment.shared.clerkRedirectURL,
            callbackUrlScheme: AppEnvironment.shared.appScheme
          )
        )
      )
    }
  }

  var body: some Scene {
    WindowGroup {
      RootView()
        .prefetchClerkImages()
        .environment(Clerk.shared)
      }
    }
}

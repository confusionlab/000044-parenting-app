import SwiftUI

@MainActor
struct ChildExperienceView: View {
  let bootstrap: ChildBootstrapEnvelope
  @ObservedObject var sessionStore: AppSessionStore
  let unityRuntimeLoader: UnityRuntimeLoader
  @ObservedObject var presentationStore: ChildPresentationStore

  @State private var launchError: String?
  @State private var hasAttemptedLaunch = false

  var body: some View {
    ZStack {
      VStack(alignment: .leading, spacing: 20) {
        Text("Launching \(bootstrap.snapshot.child.name)")
          .font(AppFont.extraBold(44))

        if unityRuntimeLoader.isEmbeddedRuntimeAvailable {
          Text("Opening the child world...")
            .font(AppFont.regular(20))
            .foregroundStyle(.secondary)
          ProgressView()
            .controlSize(.large)
        }
        else {
          Text("Unity runtime export not embedded yet. Copy the iOS export into `Vendor/Unity` before play can start.")
            .font(AppFont.regular(17))
            .foregroundStyle(.secondary)
        }

        if let message = launchError ?? sessionStore.runtimeErrorMessage {
          VStack(alignment: .leading, spacing: 10) {
            Text(message)
              .font(AppFont.regular(17))
              .foregroundStyle(.red)
            HStack(spacing: 12) {
              Button("Retry") {
                attemptLaunch()
              }
              .font(AppFont.extraBold(17))
              .buttonStyle(.borderedProminent)

              if sessionStore.runtimeErrorMessage != nil {
                Button("Dismiss") {
                  sessionStore.clearRuntimeError()
                }
                .font(AppFont.extraBold(17))
                .buttonStyle(.bordered)
              }
            }
          }
        }
      }
      .font(AppFont.regular(17))
      .padding(28)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)

      if presentationStore.mode == .menu {
        GrowKidsMenuReactNativeView()
          .ignoresSafeArea()
      }
    }
    .task(id: bootstrap.snapshot.generatedAt) {
      attemptLaunchIfNeeded()
    }
  }

  private func attemptLaunchIfNeeded() {
    guard unityRuntimeLoader.isEmbeddedRuntimeAvailable, !hasAttemptedLaunch else {
      return
    }

    hasAttemptedLaunch = true
    attemptLaunch()
  }

  private func attemptLaunch() {
    do {
      try unityRuntimeLoader.launchIfAvailable()
      launchError = nil
    } catch {
      launchError = error.localizedDescription
      hasAttemptedLaunch = false
    }
  }
}

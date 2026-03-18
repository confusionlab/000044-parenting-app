import SwiftUI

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
          .font(.system(size: 44, weight: .bold, design: .rounded))

        if unityRuntimeLoader.isEmbeddedRuntimeAvailable {
          Text("Opening the child world...")
            .font(.title3.weight(.medium))
            .foregroundStyle(.secondary)
          ProgressView()
            .controlSize(.large)
        }
        else {
          Text("Unity runtime export not embedded yet. Copy the iOS export into `Vendor/Unity` before play can start.")
            .foregroundStyle(.secondary)
        }

        if let message = launchError ?? sessionStore.runtimeErrorMessage {
          VStack(alignment: .leading, spacing: 10) {
            Text(message)
              .foregroundStyle(.red)
            HStack(spacing: 12) {
              Button("Retry") {
                attemptLaunch()
              }
              .buttonStyle(.borderedProminent)

              if sessionStore.runtimeErrorMessage != nil {
                Button("Dismiss") {
                  sessionStore.clearRuntimeError()
                }
                .buttonStyle(.bordered)
              }
            }
          }
        }
      }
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

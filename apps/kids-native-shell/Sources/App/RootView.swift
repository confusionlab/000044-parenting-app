import ClerkKitUI
import SwiftUI

struct RootView: View {
  @StateObject private var sessionStore = AppSessionStore()
  @StateObject private var unityRuntimeLoader = UnityRuntimeLoader.shared

  var body: some View {
    content
      .background(Color(red: 0.96, green: 0.93, blue: 0.88).ignoresSafeArea())
      .onOpenURL { url in
        sessionStore.handleIncomingURL(url)
      }
  }

  @ViewBuilder
  private var content: some View {
    switch sessionStore.state {
    case .loadingAuth:
      LoadingStateView(label: "Checking account...")
    case .unauthenticated:
      AuthView(isDismissable: false)
    case .awaitingLaunchContext:
      EmptyLaunchContextView()
    case .loadingSnapshot:
      LoadingStateView(label: "Loading child world...")
    case .ready(let bootstrap):
      ChildExperienceView(
        bootstrap: bootstrap,
        sessionStore: sessionStore,
        unityRuntimeLoader: unityRuntimeLoader
      )
    case .failure(let message):
      FailureStateView(message: message)
    }
  }
}

private struct LoadingStateView: View {
  let label: String

  var body: some View {
    VStack(spacing: 20) {
      ProgressView()
        .controlSize(.large)
      Text(label)
        .font(.headline)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private struct EmptyLaunchContextView: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 18) {
      Text("Open From Parent")
        .font(.largeTitle.weight(.bold))
      Text("Choose a child in the parent app, then open Grow Kids from there.")
        .font(.headline)
      Text("The child app expects a launch link with the family and child ids.")
        .foregroundStyle(.secondary)
    }
    .padding(28)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

private struct FailureStateView: View {
  let message: String

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Text("Setup Needed")
        .font(.largeTitle.weight(.bold))
      Text(message)
        .font(.body)
      Text("Finish the native configuration or re-open the app from the parent launcher.")
        .foregroundStyle(.secondary)
    }
    .padding(28)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

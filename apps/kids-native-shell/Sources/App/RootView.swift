import ClerkKit
import ClerkKitUI
import SwiftUI

struct RootView: View {
  @StateObject private var sessionStore = AppSessionStore()
  @StateObject private var unityRuntimeLoader = UnityRuntimeLoader.shared
  @StateObject private var presentationStore = ChildPresentationStore.shared

  var body: some View {
    content
      .font(AppFont.regular(17))
      .background(Color(red: 0.96, green: 0.93, blue: 0.88).ignoresSafeArea())
      .background(WindowCaptureView())
  }

  @ViewBuilder
  private var content: some View {
    switch sessionStore.state {
    case .loadingAuth:
      LoadingStateView(label: "Checking account...")
    case .unauthenticated:
      if Clerk.shared.session?.status == .active {
        LoadingStateView(label: "Checking account...")
      } else {
        AuthView(isDismissable: false)
      }
    case .selectingChild(let selector):
      ChildPickerView(selector: selector, onSelectChild: sessionStore.selectChild)
    case .loadingSnapshot:
      LoadingStateView(label: "Loading child world...")
    case .ready(let bootstrap):
      ChildExperienceView(
        bootstrap: bootstrap,
        sessionStore: sessionStore,
        unityRuntimeLoader: unityRuntimeLoader,
        presentationStore: presentationStore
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
        .font(AppFont.extraBold(17))
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

private struct ChildPickerView: View {
  let selector: ChildSelectorEnvelope
  let onSelectChild: (String) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 18) {
      Text("Choose a child")
        .font(AppFont.extraBold(34))
      if let family = selector.family {
        Text(family.name)
          .font(AppFont.regular(20))
          .foregroundStyle(.secondary)
      }
      Text("Pick the child profile for this iPad.")
        .font(AppFont.extraBold(17))
        .foregroundStyle(.secondary)

      VStack(spacing: 14) {
        ForEach(selector.children, id: \.id) { child in
          Button {
            onSelectChild(child.id)
          } label: {
            HStack(spacing: 14) {
              Text(child.avatarEmoji)
                .font(.system(size: 32))
              VStack(alignment: .leading, spacing: 4) {
                Text(child.name)
                  .font(AppFont.extraBold(17))
                  .foregroundStyle(.primary)
                Text(child.characterDisplayName)
                  .font(AppFont.regular(15))
                  .foregroundStyle(.secondary)
              }
              Spacer()
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
              RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(Color.white.opacity(0.95))
            )
          }
          .buttonStyle(.plain)
          .font(AppFont.regular(17))
        }
      }
      Spacer(minLength: 0)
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
        .font(AppFont.extraBold(34))
      Text(message)
        .font(AppFont.regular(17))
      Text("Finish setup, then reopen Grow Kids.")
        .font(AppFont.regular(17))
        .foregroundStyle(.secondary)
    }
    .padding(28)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

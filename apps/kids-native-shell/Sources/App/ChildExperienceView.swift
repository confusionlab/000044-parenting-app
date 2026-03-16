import SwiftUI

struct ChildExperienceView: View {
  let bootstrap: ChildBootstrapEnvelope
  @ObservedObject var sessionStore: AppSessionStore
  let unityRuntimeLoader: UnityRuntimeLoader

  @State private var launchError: String?

  var body: some View {
    ZStack(alignment: .topTrailing) {
      VStack(alignment: .leading, spacing: 20) {
        Text(bootstrap.snapshot.child.name)
          .font(.system(size: 44, weight: .bold, design: .rounded))
        Text("Ready for play")
          .font(.title3.weight(.medium))
          .foregroundStyle(.secondary)

        if unityRuntimeLoader.isEmbeddedRuntimeAvailable {
          Text("Unity runtime detected. Launch the child experience when you’re ready.")
            .foregroundStyle(.secondary)
        } else {
          Text("Unity runtime export not embedded yet. The child shell has auth and data ready, but it still needs the Unity iOS export copied into `Vendor/Unity` before play can start.")
            .foregroundStyle(.secondary)
        }

        if let message = launchError ?? sessionStore.runtimeErrorMessage {
          VStack(alignment: .leading, spacing: 8) {
            Text(message)
              .foregroundStyle(.red)
            if sessionStore.runtimeErrorMessage != nil {
              Button("Dismiss") {
                sessionStore.clearRuntimeError()
              }
              .buttonStyle(.bordered)
            }
          }
        }

        HStack(spacing: 12) {
          Button("Launch Child App") {
            do {
              try unityRuntimeLoader.launchIfAvailable()
              launchError = nil
            } catch {
              launchError = error.localizedDescription
            }
          }
          .buttonStyle(.borderedProminent)

          Button("Refresh") {
            sessionStore.retryBootstrap()
          }
          .buttonStyle(.bordered)
        }

        ScrollView {
          VStack(alignment: .leading, spacing: 14) {
            SnapshotCard(title: "Points today", value: "\(bootstrap.snapshot.todayPointsSummary.total)")
            SnapshotCard(title: "Unlocks", value: "\(bootstrap.snapshot.unlockedIds.count)")
            SnapshotCard(title: "Pending quests", value: "\(bootstrap.snapshot.activeQuests.count)")
            SnapshotCard(
              title: "Content release",
              value: bootstrap.snapshot.contentRelease?.version ?? "Embedded only"
            )
          }
        }
      }
      .padding(28)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)

      Button("Sign out") {
        sessionStore.signOut()
      }
      .buttonStyle(.bordered)
      .padding(24)
    }
  }
}

private struct SnapshotCard: View {
  let title: String
  let value: String

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title)
        .font(.headline)
      Text(value)
        .font(.title2.weight(.semibold))
    }
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
  }
}

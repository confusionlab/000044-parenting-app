import Foundation

struct BootstrapFileStore {
  let fileManager: FileManager = .default

  func write(_ bootstrap: ChildBootstrapEnvelope) throws {
    let directoryURL = try bridgeDirectoryURL()
    try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
    var resourceValues = URLResourceValues()
    resourceValues.isExcludedFromBackup = true
    var mutableDirectoryURL = directoryURL
    try mutableDirectoryURL.setResourceValues(resourceValues)

    let data = try encoder.encode(bootstrap)
    try data.write(to: directoryURL.appendingPathComponent("bootstrap.json"), options: .atomic)

    let unityBootstrap = UnityBootstrapSeed(
      familyId: bootstrap.launchContext.familyId,
      childId: bootstrap.launchContext.childId,
      childName: bootstrap.snapshot.child.name,
      releaseChannel: bootstrap.launchContext.channel,
      contentVersion: bootstrap.snapshot.contentRelease?.version,
      generatedAt: bootstrap.snapshot.generatedAt,
      rawBootstrapJSON: String(decoding: data, as: UTF8.self)
    )
    let unityData = try encoder.encode(unityBootstrap)
    try unityData.write(to: directoryURL.appendingPathComponent("unity-bootstrap.json"), options: .atomic)
  }

  func bridgeDirectoryURL() throws -> URL {
    guard let documentsDirectory = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first else {
      throw CocoaError(.fileNoSuchFile)
    }

    return documentsDirectory
      .appendingPathComponent("grow-bridge", isDirectory: true)
  }

  func bootstrapFileURL() throws -> URL {
    try bridgeDirectoryURL().appendingPathComponent("bootstrap.json")
  }

  private var encoder: JSONEncoder {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    return encoder
  }
}

private struct UnityBootstrapSeed: Codable {
  let familyId: String
  let childId: String
  let childName: String
  let releaseChannel: String
  let contentVersion: String?
  let generatedAt: String
  let rawBootstrapJSON: String
}

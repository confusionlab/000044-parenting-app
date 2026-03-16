import Foundation

enum UnityBridgeNotifications {
  static let didReceiveEvent = Notification.Name("GrowKidsUnityBridgeDidReceiveEvent")
}

@_cdecl("GrowKidsSendEvent")
func GrowKidsSendEvent(_ rawPointer: UnsafePointer<CChar>?) {
  guard let rawPointer else {
    return
  }

  let json = String(cString: rawPointer)
  NotificationCenter.default.post(
    name: UnityBridgeNotifications.didReceiveEvent,
    object: nil,
    userInfo: ["json": json]
  )
}

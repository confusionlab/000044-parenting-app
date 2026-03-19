import SwiftUI

enum AppFont {
  static let regularName = "Nunito-Regular"
  static let extraBoldName = "Nunito-ExtraBold"

  static func regular(_ size: CGFloat) -> Font {
    .custom(regularName, size: size)
  }

  static func extraBold(_ size: CGFloat) -> Font {
    .custom(extraBoldName, size: size)
  }
}

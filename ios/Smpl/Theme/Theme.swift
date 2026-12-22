import SwiftUI
import UIKit

enum Theme {
    static let paper = adaptive(light: (246, 244, 239), dark: (26, 25, 23))
    static let card = adaptive(light: (255, 255, 255), dark: (35, 34, 32))
    static let wash = adaptive(light: (239, 237, 231), dark: (44, 43, 39))
    static let line = adaptive(light: (228, 224, 216), dark: (61, 60, 54))
    static let ink = adaptive(light: (34, 33, 29), dark: (236, 234, 227))
    static let inkSoft = adaptive(light: (71, 71, 64), dark: (201, 198, 188))
    static let muted = adaptive(light: (106, 103, 94), dark: (156, 153, 142))
    static let brand = adaptive(light: (34, 33, 29), dark: (236, 235, 228))
    static let brandFg = adaptive(light: (246, 244, 239), dark: (28, 27, 24))
    static let accent = adaptive(light: (77, 107, 70), dark: (169, 199, 159))
    static let accentSoft = adaptive(light: (234, 241, 230), dark: (33, 43, 30))
    static let clay = adaptive(light: (154, 91, 63), dark: (224, 161, 132))
    static let claySoft = adaptive(light: (251, 240, 234), dark: (44, 33, 28))
    static let danger = adaptive(light: (185, 28, 28), dark: (242, 145, 137))
    static let dangerSoft = adaptive(light: (253, 242, 241), dark: (46, 25, 23))

    private static func adaptive(
        light: (CGFloat, CGFloat, CGFloat),
        dark: (CGFloat, CGFloat, CGFloat)
    ) -> Color {
        Color(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: rgb.0 / 255, green: rgb.1 / 255, blue: rgb.2 / 255, alpha: 1)
        })
    }
}

struct PaperBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .background(Theme.paper.ignoresSafeArea())
    }
}

extension View {
    func paperBackground() -> some View {
        modifier(PaperBackground())
    }
}

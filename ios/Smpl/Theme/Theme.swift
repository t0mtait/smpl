import SwiftUI

enum Theme {
    static let paper = Color(red: 246 / 255, green: 244 / 255, blue: 239 / 255)
    static let card = Color.white
    static let wash = Color(red: 239 / 255, green: 237 / 255, blue: 231 / 255)
    static let line = Color(red: 228 / 255, green: 224 / 255, blue: 216 / 255)
    static let ink = Color(red: 34 / 255, green: 33 / 255, blue: 29 / 255)
    static let inkSoft = Color(red: 71 / 255, green: 71 / 255, blue: 64 / 255)
    static let muted = Color(red: 106 / 255, green: 103 / 255, blue: 94 / 255)
    static let brand = Color(red: 34 / 255, green: 33 / 255, blue: 29 / 255)
    static let brandFg = Color(red: 246 / 255, green: 244 / 255, blue: 239 / 255)
    static let accent = Color(red: 77 / 255, green: 107 / 255, blue: 70 / 255)
    static let accentSoft = Color(red: 234 / 255, green: 241 / 255, blue: 230 / 255)
    static let clay = Color(red: 154 / 255, green: 91 / 255, blue: 63 / 255)
    static let claySoft = Color(red: 251 / 255, green: 240 / 255, blue: 234 / 255)
    static let danger = Color(red: 185 / 255, green: 28 / 255, blue: 28 / 255)
    static let dangerSoft = Color(red: 254 / 255, green: 242 / 255, blue: 242 / 255)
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

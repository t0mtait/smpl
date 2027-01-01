import SwiftUI
import UIKit

enum Theme {
    static let paper = adaptive(ThemeTokens.paper)
    static let card = adaptive(ThemeTokens.card)
    static let wash = adaptive(ThemeTokens.wash)
    static let line = adaptive(ThemeTokens.line)
    static let lineSoft = adaptive(ThemeTokens.lineSoft)
    static let lineStrong = adaptive(ThemeTokens.lineStrong)
    static let ink = adaptive(ThemeTokens.ink)
    static let inkSoft = adaptive(ThemeTokens.inkSoft)
    static let muted = adaptive(ThemeTokens.muted)
    static let brand = adaptive(ThemeTokens.brand)
    static let brandFg = adaptive(ThemeTokens.brandFg)
    static let accent = adaptive(ThemeTokens.accent)
    static let accentSoft = adaptive(ThemeTokens.accentSoft)
    static let clay = adaptive(ThemeTokens.clay)
    static let claySoft = adaptive(ThemeTokens.claySoft)
    static let clayMark = adaptive(ThemeTokens.clayMark)
    static let danger = adaptive(ThemeTokens.danger)
    static let dangerSoft = adaptive(ThemeTokens.dangerSoft)

    static func display(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom("Fraunces", size: size).weight(weight)
    }

    static func sans(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom("Inter", size: size).weight(weight)
    }

    private static func adaptive(_ pair: ThemeTokens.ColorPair) -> Color {
        Color(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? pair.dark : pair.light
            return UIColor(red: CGFloat(rgb.r) / 255, green: CGFloat(rgb.g) / 255, blue: CGFloat(rgb.b) / 255, alpha: 1)
        })
    }
}

enum ChipPalette {
    static func pair(for category: String) -> (fg: Color, bg: Color) {
        let key = category.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if let mapped = mappedIndex(key) { return chip(mapped) }
        guard !key.isEmpty else { return chip(8) }
        return chip(hashIndex(key) % 8 + 1)
    }

    static func subcategoryPair(_ subcategory: String, category: String) -> (fg: Color, bg: Color) {
        let key = subcategory.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !key.isEmpty else { return (Theme.muted, Theme.wash) }
        let categoryIndex = index(for: category)
        var idx = hashIndex(key) % 8
        if idx + 1 == categoryIndex {
            idx = (idx + 1) % 8
        }
        return chip(idx + 1)
    }

    private static func index(for category: String) -> Int {
        let key = category.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if let mapped = mappedIndex(key) { return mapped }
        if key.isEmpty { return 8 }
        return hashIndex(key) % 8 + 1
    }

    private static func mappedIndex(_ key: String) -> Int? {
        switch key {
        case "clothing": return 7
        case "electronics", "computer", "phone", "console": return 3
        case "home", "furniture", "appliance", "christmas": return 1
        case "kitchen": return 4
        case "sports", "camping", "health": return 6
        case "hobbies", "hobby", "toys", "books", "entertainment": return 5
        case "tools", "vehicle": return 2
        case "misc", "documents", "jewelry", "uncategorized": return 8
        default: return nil
        }
    }

    private static func hashIndex(_ key: String) -> Int {
        var hash = 0
        for scalar in key.unicodeScalars {
            hash = (hash << 5) &- hash &+ Int(scalar.value)
            hash = Int(Int32(truncatingIfNeeded: hash))
        }
        return abs(hash)
    }

    static func chip(_ n: Int) -> (fg: Color, bg: Color) {
        let pair = ThemeTokens.chip(n)
        return (adaptive(pair.fg), adaptive(pair.bg))
    }

    private static func adaptive(_ pair: ThemeTokens.ColorPair) -> Color {
        Color(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? pair.dark : pair.light
            return UIColor(red: CGFloat(rgb.r) / 255, green: CGFloat(rgb.g) / 255, blue: CGFloat(rgb.b) / 255, alpha: 1)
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

    func smplScreen() -> some View {
        self
            .paperBackground()
            .font(Theme.sans(16))
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
    }
}

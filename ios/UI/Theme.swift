import SwiftUI
import UIKit

enum Theme {
    static let paper = adaptive(light: (246, 244, 239), dark: (26, 25, 23))
    static let card = adaptive(light: (255, 255, 255), dark: (35, 34, 32))
    static let wash = adaptive(light: (239, 237, 231), dark: (44, 43, 39))
    static let line = adaptive(light: (228, 224, 216), dark: (61, 60, 54))
    static let lineSoft = adaptive(light: (238, 235, 228), dark: (46, 45, 41))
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

    static func display(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom("Fraunces", size: size).weight(weight)
    }

    static func sans(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom("Inter", size: size).weight(weight)
    }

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
        switch ((n - 1) % 8) + 1 {
        case 1: return (adaptive((77, 107, 70), (169, 199, 159)), adaptive((234, 241, 230), (33, 43, 30)))
        case 2: return (adaptive((154, 91, 63), (224, 161, 132)), adaptive((251, 240, 234), (44, 33, 28)))
        case 3: return (adaptive((70, 94, 122), (156, 184, 214)), adaptive((236, 241, 246), (28, 36, 46)))
        case 4: return (adaptive((125, 101, 16), (217, 188, 114)), adaptive((251, 243, 221), (44, 37, 19)))
        case 5: return (adaptive((117, 84, 122), (201, 168, 206)), adaptive((243, 238, 245), (40, 32, 42)))
        case 6: return (adaptive((43, 106, 102), (126, 190, 184)), adaptive((232, 243, 242), (24, 40, 39)))
        case 7: return (adaptive((140, 78, 86), (214, 156, 162)), adaptive((248, 236, 237), (44, 30, 32)))
        default: return (adaptive((106, 103, 94), (168, 164, 154)), adaptive((239, 237, 231), (44, 43, 39)))
        }
    }

    private static func adaptive(
        _ light: (CGFloat, CGFloat, CGFloat),
        _ dark: (CGFloat, CGFloat, CGFloat)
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

    func smplScreen() -> some View {
        self
            .paperBackground()
            .font(Theme.sans(16))
            .toolbarBackground(Theme.paper, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
    }
}

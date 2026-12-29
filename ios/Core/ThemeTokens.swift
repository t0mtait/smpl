import Foundation

/// RGB color constants matching `app/globals.css`. Foundation-only so `CoreTests`
/// can verify parity with the web palette on Linux.
enum ThemeTokens {
    typealias RGB = (r: Int, g: Int, b: Int)

    struct ColorPair: Equatable {
        let light: RGB
        let dark: RGB

        static func == (lhs: ColorPair, rhs: ColorPair) -> Bool {
            lhs.light == rhs.light && lhs.dark == rhs.dark
        }
    }

    struct ChipColorPair: Equatable {
        let fg: ColorPair
        let bg: ColorPair
    }

    static let paper = ColorPair(light: (246, 244, 239), dark: (16, 15, 14))
    static let card = ColorPair(light: (255, 255, 255), dark: (25, 24, 22))
    static let wash = ColorPair(light: (239, 237, 231), dark: (34, 33, 30))
    static let line = ColorPair(light: (228, 224, 216), dark: (51, 50, 45))
    static let lineSoft = ColorPair(light: (238, 235, 228), dark: (36, 35, 32))
    static let ink = ColorPair(light: (34, 33, 29), dark: (236, 234, 227))
    static let inkSoft = ColorPair(light: (71, 71, 64), dark: (201, 198, 188))
    static let muted = ColorPair(light: (106, 103, 94), dark: (156, 153, 142))
    static let brand = ColorPair(light: (34, 33, 29), dark: (236, 235, 228))
    static let brandFg = ColorPair(light: (246, 244, 239), dark: (28, 27, 24))
    static let accent = ColorPair(light: (77, 107, 70), dark: (169, 199, 159))
    static let accentSoft = ColorPair(light: (234, 241, 230), dark: (33, 43, 30))
    static let clay = ColorPair(light: (154, 91, 63), dark: (224, 161, 132))
    static let claySoft = ColorPair(light: (251, 240, 234), dark: (44, 33, 28))
    static let danger = ColorPair(light: (185, 28, 28), dark: (242, 145, 137))
    static let dangerSoft = ColorPair(light: (253, 242, 241), dark: (46, 25, 23))

    static func chip(_ n: Int) -> ChipColorPair {
        switch ((n - 1) % 8) + 1 {
        case 1:
            return ChipColorPair(
                fg: ColorPair(light: (77, 107, 70), dark: (169, 199, 159)),
                bg: ColorPair(light: (234, 241, 230), dark: (33, 43, 30))
            )
        case 2:
            return ChipColorPair(
                fg: ColorPair(light: (154, 91, 63), dark: (224, 161, 132)),
                bg: ColorPair(light: (251, 240, 234), dark: (44, 33, 28))
            )
        case 3:
            return ChipColorPair(
                fg: ColorPair(light: (70, 94, 122), dark: (151, 185, 219)),
                bg: ColorPair(light: (236, 241, 246), dark: (28, 36, 46))
            )
        case 4:
            return ChipColorPair(
                fg: ColorPair(light: (125, 101, 16), dark: (217, 188, 114)),
                bg: ColorPair(light: (251, 243, 221), dark: (44, 37, 19))
            )
        case 5:
            return ChipColorPair(
                fg: ColorPair(light: (117, 84, 122), dark: (194, 160, 199)),
                bg: ColorPair(light: (243, 238, 245), dark: (39, 32, 43))
            )
        case 6:
            return ChipColorPair(
                fg: ColorPair(light: (43, 106, 102), dark: (128, 197, 191)),
                bg: ColorPair(light: (232, 243, 242), dark: (26, 42, 41))
            )
        case 7:
            return ChipColorPair(
                fg: ColorPair(light: (140, 78, 86), dark: (220, 152, 158)),
                bg: ColorPair(light: (248, 236, 237), dark: (46, 30, 33))
            )
        default:
            return ChipColorPair(
                fg: ColorPair(light: (106, 103, 94), dark: (156, 153, 142)),
                bg: ColorPair(light: (239, 237, 231), dark: (34, 33, 30))
            )
        }
    }
}

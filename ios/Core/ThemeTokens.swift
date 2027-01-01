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

    static let paper = ColorPair(light: (241, 238, 230), dark: (16, 15, 14))
    static let card = ColorPair(light: (255, 255, 255), dark: (25, 24, 22))
    static let wash = ColorPair(light: (232, 228, 219), dark: (34, 33, 30))
    static let line = ColorPair(light: (206, 200, 189), dark: (51, 50, 45))
    static let lineSoft = ColorPair(light: (222, 217, 207), dark: (36, 35, 32))
    /// The edge of a field or button: 3:1 on card and paper.
    static let lineStrong = ColorPair(light: (138, 132, 119), dark: (112, 109, 100))
    static let ink = ColorPair(light: (22, 21, 18), dark: (236, 234, 227))
    static let inkSoft = ColorPair(light: (52, 51, 45), dark: (201, 198, 188))
    static let muted = ColorPair(light: (82, 79, 71), dark: (156, 153, 142))
    static let brand = ColorPair(light: (22, 21, 18), dark: (236, 235, 228))
    static let brandFg = ColorPair(light: (247, 245, 240), dark: (28, 27, 24))
    static let accent = ColorPair(light: (53, 84, 47), dark: (169, 199, 159))
    static let accentSoft = ColorPair(light: (226, 237, 221), dark: (33, 43, 30))
    static let clay = ColorPair(light: (130, 66, 40), dark: (224, 161, 132))
    static let claySoft = ColorPair(light: (248, 233, 225), dark: (44, 33, 28))
    static let clayMark = ColorPair(light: (174, 98, 63), dark: (208, 147, 117))
    static let danger = ColorPair(light: (160, 20, 20), dark: (242, 145, 137))
    static let dangerSoft = ColorPair(light: (252, 236, 234), dark: (46, 25, 23))

    static func chip(_ n: Int) -> ChipColorPair {
        switch ((n - 1) % 8) + 1 {
        case 1:
            return ChipColorPair(
                fg: ColorPair(light: (53, 84, 47), dark: (169, 199, 159)),
                bg: ColorPair(light: (226, 237, 221), dark: (33, 43, 30))
            )
        case 2:
            return ChipColorPair(
                fg: ColorPair(light: (130, 66, 40), dark: (224, 161, 132)),
                bg: ColorPair(light: (248, 233, 225), dark: (44, 33, 28))
            )
        case 3:
            return ChipColorPair(
                fg: ColorPair(light: (48, 73, 102), dark: (151, 185, 219)),
                bg: ColorPair(light: (228, 236, 244), dark: (28, 36, 46))
            )
        case 4:
            return ChipColorPair(
                fg: ColorPair(light: (102, 78, 8), dark: (217, 188, 114)),
                bg: ColorPair(light: (249, 239, 210), dark: (44, 37, 19))
            )
        case 5:
            return ChipColorPair(
                fg: ColorPair(light: (94, 62, 100), dark: (194, 160, 199)),
                bg: ColorPair(light: (238, 231, 241), dark: (39, 32, 43))
            )
        case 6:
            return ChipColorPair(
                fg: ColorPair(light: (29, 86, 82), dark: (128, 197, 191)),
                bg: ColorPair(light: (224, 239, 238), dark: (26, 42, 41))
            )
        case 7:
            return ChipColorPair(
                fg: ColorPair(light: (118, 56, 65), dark: (220, 152, 158)),
                bg: ColorPair(light: (245, 229, 231), dark: (46, 30, 33))
            )
        default:
            return ChipColorPair(
                fg: ColorPair(light: (82, 79, 71), dark: (156, 153, 142)),
                bg: ColorPair(light: (232, 228, 219), dark: (34, 33, 30))
            )
        }
    }
}

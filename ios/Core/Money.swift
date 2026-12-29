import Foundation

/// What someone typed in a price field.
enum MoneyInput: Equatable {
    /// Left empty: never recorded. Not the same as `0`, which is free.
    case blank
    case value(Double)
    case invalid

    /// `nil` when the text is not a price; `.some(nil)` when it was left blank.
    var amount: Double?? {
        switch self {
        case .blank: return .some(nil)
        case .value(let value): return .some(value)
        case .invalid: return nil
        }
    }
}

enum Money {
    /// Reads a price typed with either decimal separator. `12,50` and `12.50`
    /// are the same price everywhere. `1.299` follows the phone's region.
    static func parse(_ text: String, locale: Locale = .current) -> MoneyInput {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return .blank }

        // Digits in runs, split by the separators between them.
        var runs = [""]
        var separators: [Character] = []
        for character in trimmed {
            if let digit = character.wholeNumberValue, (0...9).contains(digit) {
                runs[runs.count - 1].append(String(digit))
            } else if character == "." || character == "," || character == "٫" || character == "٬" {
                separators.append(character)
                runs.append("")
            } else if character.isWhitespace || character == "'" || character == "’" {
                continue // A thousands separator in some regions.
            } else {
                return .invalid
            }
        }
        guard runs.contains(where: { !$0.isEmpty }) else { return .invalid }
        guard let last = separators.last else { return number(runs[0], "") }

        let hasDecimals: Bool
        if separators.contains(where: { $0 != last }) {
            hasDecimals = true
        } else if separators.count > 1 {
            hasDecimals = false
        } else if String(last) == (locale.decimalSeparator ?? ".") {
            hasDecimals = true
        } else {
            hasDecimals = !(runs[1].count == 3 && (1...3).contains(runs[0].count) && runs[0] != "0")
        }

        // The decimal separator appears once, after every thousands separator.
        if hasDecimals, separators.dropLast().contains(last) { return .invalid }
        let whole = hasDecimals ? Array(runs.dropLast()) : runs
        if whole.count > 1 {
            // Groups are three digits, or two in India except the last.
            guard (1...3).contains(whole[0].count), whole[whole.count - 1].count == 3,
                  whole.dropFirst().allSatisfy({ $0.count == 2 || $0.count == 3 }) else { return .invalid }
        }
        return number(whole.joined(), hasDecimals ? runs[runs.count - 1] : "")
    }

    /// A stored price as editable text, with the region's decimal separator.
    static func fieldText(_ value: Double?, locale: Locale = .current) -> String {
        guard let value, value.isFinite else { return "" }
        let formatter = NumberFormatter()
        formatter.locale = locale
        formatter.numberStyle = .decimal
        formatter.usesGroupingSeparator = false
        let whole = value.truncatingRemainder(dividingBy: 1) == 0
        formatter.minimumFractionDigits = whole ? 0 : 2
        formatter.maximumFractionDigits = 2
        return formatter.string(from: NSNumber(value: value)) ?? ""
    }

    private static func number(_ whole: String, _ fraction: String) -> MoneyInput {
        guard let value = Double("\(whole.isEmpty ? "0" : whole).\(fraction.isEmpty ? "0" : fraction)"), value.isFinite else {
            return .invalid
        }
        return .value(value)
    }
}

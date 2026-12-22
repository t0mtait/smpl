import Foundation

enum Formatters {
    static func money(_ value: Double?, currency: String) -> String {
        guard let value, value.isFinite else { return "—" }
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = Locale(identifier: "en_US")
        let whole = value.truncatingRemainder(dividingBy: 1) == 0
        formatter.maximumFractionDigits = whole ? 0 : 2
        formatter.minimumFractionDigits = whole ? 0 : 2
        let amount = formatter.string(from: NSNumber(value: value)) ?? String(value)
        let symbol = currencySymbol(currency)
        if value < 0 {
            return "-\(symbol)\(amount.replacingOccurrences(of: "-", with: ""))"
        }
        return "\(symbol)\(amount)"
    }

    /// Display symbol only. Dollar currencies render as `$`, never `US$` or `CA$`.
    static func currencySymbol(_ currency: String) -> String {
        switch currency.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() {
        case "EUR": return "€"
        case "GBP": return "£"
        case "JPY", "CNY": return "¥"
        case "INR": return "₹"
        case "CHF": return "CHF"
        case "SEK", "NOK", "DKK": return "kr"
        case "BRL": return "R$"
        default: return "$"
        }
    }

    static func category(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "Misc" }
        return trimmed
            .split(whereSeparator: \.isWhitespace)
            .map { word in
                let s = String(word)
                return s.prefix(1).uppercased() + s.dropFirst().lowercased()
            }
            .joined(separator: " ")
    }

    /// Calendar dates are YYYY-MM-DD local strings, matching the server.
    static func todayLocal() -> String {
        dateOnly(Date())
    }

    static func dateOnly(_ date: Date) -> String {
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
        let y = parts.year ?? 1970
        let m = parts.month ?? 1
        let d = parts.day ?? 1
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    static func parseDateOnly(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        let iso = String(value.prefix(10))
        let bits = iso.split(separator: "-")
        guard bits.count == 3,
              let y = Int(bits[0]),
              let m = Int(bits[1]),
              let d = Int(bits[2])
        else { return nil }
        var comps = DateComponents()
        comps.year = y
        comps.month = m
        comps.day = d
        return Calendar.current.date(from: comps)
    }

    /// Whole local calendar days between a date string and now. Never uses UTC midnight.
    static func daysSince(_ value: String?, now: Date = Date()) -> Int? {
        guard let start = parseDateOnly(value) else { return nil }
        let cal = Calendar.current
        let from = cal.startOfDay(for: start)
        let to = cal.startOfDay(for: now)
        return cal.dateComponents([.day], from: from, to: to).day
    }

    static func displayDate(_ value: String?) -> String {
        guard let date = parseDateOnly(value) else { return "—" }
        let formatter = DateFormatter()
        formatter.calendar = Calendar.current
        formatter.locale = Locale.current
        formatter.timeZone = TimeZone.current
        formatter.dateStyle = .medium
        formatter.timeStyle = .none
        return formatter.string(from: date)
    }
}

enum Cooldown {
    static let defaultDays = 30
    static let purgatoryDays = 30

    static func daysWaiting(createdAt: String) -> Int {
        max(0, Formatters.daysSince(String(createdAt.prefix(10))) ?? 0)
    }

    static func remaining(createdAt: String, cooldownDays: Int) -> Int {
        max(0, cooldownDays - daysWaiting(createdAt: createdAt))
    }

    static func progress(createdAt: String, cooldownDays: Int) -> Double {
        let total = max(cooldownDays, 1)
        return min(Double(daysWaiting(createdAt: createdAt)) / Double(total), 1)
    }

    static func isReady(createdAt: String, cooldownDays: Int) -> Bool {
        daysWaiting(createdAt: createdAt) >= cooldownDays
    }
}

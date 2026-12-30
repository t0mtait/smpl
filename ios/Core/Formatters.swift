import Foundation

extension Array where Element == String {
    /// The one name, or how many there are.
    var summary: String { count == 1 ? self[0] : "\(count) items" }
}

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

    /// Dates sent to the server are always Gregorian, whatever calendar the phone shows.
    static var localCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        return calendar
    }

    /// Calendar dates are YYYY-MM-DD local strings, matching the server.
    static func todayLocal(now: Date = Date(), calendar: Calendar = localCalendar) -> String {
        dateOnly(now, calendar: calendar)
    }

    static func dateOnly(_ date: Date, calendar: Calendar = localCalendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 1970, parts.month ?? 1, parts.day ?? 1)
    }

    static func parseDateOnly(_ value: String?, calendar: Calendar = localCalendar) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        let bits = value.prefix(10).split(separator: "-")
        guard bits.count == 3, let y = Int(bits[0]), let m = Int(bits[1]), let d = Int(bits[2]) else { return nil }
        return calendar.date(from: DateComponents(year: y, month: m, day: d))
    }

    /// The local calendar date of a server timestamp. The server stores
    /// "YYYY-MM-DD HH:MM:SS" in UTC. A plain date has no time zone and is kept.
    static func localDate(fromInstant value: String, calendar: Calendar = localCalendar) -> String {
        guard value.count > 10 else { return value }
        let time = value.dropFirst(11).prefix(8).split(separator: ":").compactMap { Int($0) }
        guard time.count == 3 else { return String(value.prefix(10)) }
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(secondsFromGMT: 0)!
        guard let day = parseDateOnly(value, calendar: utc),
              let instant = utc.date(byAdding: .second, value: time[0] * 3600 + time[1] * 60 + time[2], to: day)
        else { return String(value.prefix(10)) }
        return dateOnly(instant, calendar: calendar)
    }

    /// Whole local calendar days between a date string and now. Never uses UTC midnight.
    static func daysSince(_ value: String?, now: Date = Date(), calendar: Calendar = localCalendar) -> Int? {
        guard let start = parseDateOnly(value, calendar: calendar) else { return nil }
        return calendar.dateComponents([.day], from: calendar.startOfDay(for: start), to: calendar.startOfDay(for: now)).day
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
    static let maxDays = 3650
    static let purgatoryDays = 30

    static func daysWaiting(createdAt: String, now: Date = Date(), calendar: Calendar = Formatters.localCalendar) -> Int {
        let start = Formatters.localDate(fromInstant: createdAt, calendar: calendar)
        return max(0, Formatters.daysSince(start, now: now, calendar: calendar) ?? 0)
    }

    static func remaining(createdAt: String, cooldownDays: Int, now: Date = Date(), calendar: Calendar = Formatters.localCalendar) -> Int {
        max(0, cooldownDays - daysWaiting(createdAt: createdAt, now: now, calendar: calendar))
    }

    static func progress(createdAt: String, cooldownDays: Int) -> Double {
        min(Double(daysWaiting(createdAt: createdAt)) / Double(max(cooldownDays, 1)), 1)
    }

    static func isReady(createdAt: String, cooldownDays: Int) -> Bool {
        daysWaiting(createdAt: createdAt) >= cooldownDays
    }
}

import Foundation

/// A local notification for the day something is ready to decide on.
struct Reminder: Equatable {
    enum Kind: String {
        case cooldown, purgatory
    }

    static let hour = 9
    /// iOS keeps at most 64 pending notifications per app.
    static let limit = 60

    let kind: Kind
    let itemID: Int
    let title: String
    let body: String
    let date: Date

    var id: String { "smpl.\(kind.rawValue).\(itemID)" }

    /// Every reminder still to come, soonest first.
    static func plan(
        wishlist: [WishlistItem],
        items: [InventoryItem],
        now: Date = Date(),
        calendar: Calendar = Formatters.localCalendar
    ) -> [Reminder] {
        func morning(_ start: String?, plus days: Int) -> Date? {
            guard let day = Formatters.parseDateOnly(start, calendar: calendar),
                  let end = calendar.date(byAdding: .day, value: days, to: day) else { return nil }
            return calendar.date(bySettingHour: hour, minute: 0, second: 0, of: end)
        }
        let waits = wishlist.compactMap { item -> Reminder? in
            let start = Formatters.localDate(fromInstant: item.createdAt, calendar: calendar)
            guard let date = morning(start, plus: item.cooldownDays) else { return nil }
            return Reminder(kind: .cooldown, itemID: item.id, title: "Ready to decide", body: "The wait for \(item.name) is over. Still want it?", date: date)
        }
        let parked = items.filter(\.isPurgatory).compactMap { item -> Reminder? in
            guard let date = morning(item.purgatoryDate, plus: Cooldown.purgatoryDays) else { return nil }
            return Reminder(kind: .purgatory, itemID: item.id, title: "Time to decide", body: "\(item.name) has been in Purgatory for \(Cooldown.purgatoryDays) days. Keep it or let it go?", date: date)
        }
        return Array((waits + parked).filter { $0.date > now }.sorted { ($0.date, $0.id) < ($1.date, $1.id) }.prefix(limit))
    }
}

import Foundation

/// What the widget shows. The app saves it after every load and change, and
/// removes it at sign-out.
struct WidgetSnapshot: Codable, Equatable {
    struct Wait: Codable, Equatable {
        let name: String
        let createdAt: String
        let cooldownDays: Int
    }

    private static let key = "smpl.widget"

    let waits: [Wait]

    init(wishlist: [WishlistItem]) {
        waits = wishlist.map { Wait(name: $0.name, createdAt: $0.createdAt, cooldownDays: $0.cooldownDays) }
    }

    private init(waits: [Wait]) {
        self.waits = waits
    }

    /// For the widget gallery.
    static let sample = WidgetSnapshot(waits: [Wait(name: "Walking boots", createdAt: "2026-01-01 12:00:00", cooldownDays: 14)])

    /// The item whose wait ends first, and its days left (0 is ready now).
    func next(on date: Date, calendar: Calendar = Formatters.localCalendar) -> (name: String, days: Int)? {
        waits
            .map { ($0.name, Cooldown.remaining(createdAt: $0.createdAt, cooldownDays: $0.cooldownDays, now: date, calendar: calendar)) }
            .min { $0.1 < $1.1 }
    }

    static func load(from defaults: UserDefaults = AppConfig.defaults) -> WidgetSnapshot? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(WidgetSnapshot.self, from: $0) }
    }

    func save(to defaults: UserDefaults = AppConfig.defaults) {
        defaults.set(try? JSONEncoder().encode(self), forKey: Self.key)
    }

    static func clear(in defaults: UserDefaults = AppConfig.defaults) {
        defaults.removeObject(forKey: key)
    }
}

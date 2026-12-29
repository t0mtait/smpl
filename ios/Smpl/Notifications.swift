import UserNotifications

/// Local notifications for waits that end. No server is involved, so a change
/// made on the web reaches them the next time the app loads.
@MainActor
enum Notifications {
    private static let key = "smpl.reminders"
    private static var center: UNUserNotificationCenter { .current() }

    static var enabled: Bool {
        get { UserDefaults.standard.object(forKey: key) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }

    static func isDenied() async -> Bool {
        await center.notificationSettings().authorizationStatus == .denied
    }

    /// Asks once. Called when the first wait starts, never at launch.
    static func askIfNeeded() async {
        guard enabled, await center.notificationSettings().authorizationStatus == .notDetermined else { return }
        _ = try? await center.requestAuthorization(options: [.alert, .sound])
    }

    /// Replaces every pending reminder with the current plan.
    static func sync(wishlist: [WishlistItem], items: [InventoryItem]) {
        removePending()
        guard enabled else { return }
        for reminder in Reminder.plan(wishlist: wishlist, items: items) {
            let content = UNMutableNotificationContent()
            content.title = reminder.title
            content.body = reminder.body
            content.sound = .default
            content.userInfo = ["kind": reminder.kind.rawValue]
            let parts = Formatters.localCalendar.dateComponents([.year, .month, .day, .hour, .minute], from: reminder.date)
            let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
            center.add(UNNotificationRequest(identifier: reminder.id, content: content, trigger: trigger))
        }
    }

    static func removePending() {
        center.removeAllPendingNotificationRequests()
    }

    static func removeAll() {
        removePending()
        center.removeAllDeliveredNotifications()
    }
}

final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationDelegate()

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let kind = response.notification.request.content.userInfo["kind"] as? String
        await MainActor.run {
            AppRouter.shared.tab = kind == Reminder.Kind.purgatory.rawValue ? .purgatory : .wishlist
        }
    }
}

import SwiftUI
import UIKit
import UserNotifications

@main
struct SmplApp: App {
    @StateObject private var session = SessionStore()
    @StateObject private var appearance = AppearanceStore()

    init() {
        UNUserNotificationCenter.current().delegate = NotificationDelegate.shared
        let nav = UINavigationBarAppearance()
        nav.configureWithOpaqueBackground()
        nav.backgroundColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 26 / 255, green: 25 / 255, blue: 23 / 255, alpha: 1)
                : UIColor(red: 246 / 255, green: 244 / 255, blue: 239 / 255, alpha: 1)
        }
        nav.shadowColor = .clear
        let titleFont = UIFont(name: "Fraunces", size: 17) ?? .systemFont(ofSize: 17, weight: .semibold)
        let largeFont = UIFont(name: "Fraunces", size: 32) ?? .systemFont(ofSize: 32, weight: .regular)
        let ink = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 236 / 255, green: 234 / 255, blue: 227 / 255, alpha: 1)
                : UIColor(red: 34 / 255, green: 33 / 255, blue: 29 / 255, alpha: 1)
        }
        nav.titleTextAttributes = [.font: titleFont, .foregroundColor: ink]
        nav.largeTitleTextAttributes = [.font: largeFont, .foregroundColor: ink]
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
        UINavigationBar.appearance().compactAppearance = nav
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .environmentObject(appearance)
                .environmentObject(AppRouter.shared)
                .preferredColorScheme(appearance.preference.colorScheme)
                .tint(Theme.accent)
        }
    }
}

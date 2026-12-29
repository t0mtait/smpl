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
        nav.backgroundColor = Self.dynamicColor(ThemeTokens.paper)
        nav.shadowColor = .clear
        let titleFont = UIFont(name: "Fraunces", size: 17) ?? .systemFont(ofSize: 17, weight: .semibold)
        let largeFont = UIFont(name: "Fraunces", size: 32) ?? .systemFont(ofSize: 32, weight: .regular)
        let ink = Self.dynamicColor(ThemeTokens.ink)
        nav.titleTextAttributes = [.font: titleFont, .foregroundColor: ink]
        nav.largeTitleTextAttributes = [.font: largeFont, .foregroundColor: ink]
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
        UINavigationBar.appearance().compactAppearance = nav
    }

    private static func dynamicColor(_ pair: ThemeTokens.ColorPair) -> UIColor {
        UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? pair.dark : pair.light
            return UIColor(red: CGFloat(rgb.r) / 255, green: CGFloat(rgb.g) / 255, blue: CGFloat(rgb.b) / 255, alpha: 1)
        }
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

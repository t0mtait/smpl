import SwiftUI

@main
struct SmplApp: App {
    @StateObject private var session = SessionStore()
    @StateObject private var appearance = AppearanceStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .environmentObject(appearance)
                .preferredColorScheme(appearance.preference.colorScheme)
                .tint(Theme.accent)
        }
    }
}

import SwiftUI

/// Where the app is. Notifications, the widget and the share sheet use it too.
@MainActor
final class AppRouter: ObservableObject {
    static let shared = AppRouter()

    @Published var tab: AppTab = .inventory
    /// A link from the share sheet, waiting for the add form.
    @Published var sharedLink: SharedLink?

    func open(_ url: URL) {
        guard url.scheme == "smpl" else { return }
        switch url.host {
        case "wishlist": tab = .wishlist
        case "purgatory": tab = .purgatory
        case "inventory": tab = .inventory
        default: break
        }
    }

    func openKeptLink() {
        guard let link = SharedLink.takeKept() else { return }
        tab = .wishlist
        sharedLink = link
    }
}

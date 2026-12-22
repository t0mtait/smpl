import SwiftUI

enum AppTab: Hashable {
    case wishlist
    case inventory
    case purgatory
    case profile
}

struct MainTabView: View {
    @State private var tab: AppTab = .inventory

    var body: some View {
        TabView(selection: $tab) {
            WishlistView()
                .tabItem { Label("Wishlist", systemImage: "heart") }
                .tag(AppTab.wishlist)
            InventoryView()
                .tabItem { Label("Inventory", systemImage: "shippingbox") }
                .tag(AppTab.inventory)
            PurgatoryView()
                .tabItem { Label("Purgatory", systemImage: "flame") }
                .tag(AppTab.purgatory)
            ProfileView()
                .tabItem { Label("Profile", systemImage: "person") }
                .tag(AppTab.profile)
        }
        .toolbarBackground(Theme.paper, for: .tabBar)
    }
}

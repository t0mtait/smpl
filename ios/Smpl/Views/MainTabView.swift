import SwiftUI

struct MainTabView: View {
    @EnvironmentObject private var session: SessionStore

    var body: some View {
        TabView {
            WishlistView()
                .tabItem { Label("Wishlist", systemImage: "heart") }
            InventoryView()
                .tabItem { Label("Inventory", systemImage: "shippingbox") }
            PurgatoryView()
                .tabItem { Label("Purgatory", systemImage: "flame") }
        }
        .toolbarBackground(Theme.paper, for: .tabBar)
    }
}

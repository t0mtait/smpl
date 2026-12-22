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
        ZStack {
            tabPage(.wishlist) { WishlistView() }
            tabPage(.inventory) { InventoryView() }
            tabPage(.purgatory) { PurgatoryView() }
            tabPage(.profile) { ProfileView() }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            SmplTabBar(selection: $tab)
        }
    }

    private func tabPage<Content: View>(_ value: AppTab, @ViewBuilder content: () -> Content) -> some View {
        content()
            .opacity(tab == value ? 1 : 0)
            .allowsHitTesting(tab == value)
            .accessibilityHidden(tab != value)
    }
}

struct SmplTabBar: View {
    @Binding var selection: AppTab

    var body: some View {
        HStack(spacing: 0) {
            tab(.wishlist, title: "Wishlist", icon: "IconHeart")
            tab(.inventory, title: "Inventory", icon: "IconBox")
            tab(.purgatory, title: "Purgatory", icon: "IconFlame")
            tab(.profile, title: "Profile", icon: "IconPerson")
        }
        .padding(.top, 8)
        .padding(.bottom, 6)
        .background(Theme.card.opacity(0.96))
        .overlay(alignment: .top) {
            Rectangle()
                .fill(Theme.line)
                .frame(height: 1)
        }
    }

    private func tab(_ value: AppTab, title: String, icon: String) -> some View {
        let active = selection == value
        return Button {
            selection = value
        } label: {
            VStack(spacing: 4) {
                if active {
                    Capsule()
                        .fill(Theme.accent)
                        .frame(width: 28, height: 2)
                } else {
                    Color.clear.frame(width: 28, height: 2)
                }
                SmplIcon(name: icon, size: 18)
                    .foregroundStyle(active ? Theme.accent : Theme.muted)
                    .scaleEffect(active ? 1.08 : 1)
                Text(title)
                    .font(Theme.sans(10, weight: active ? .bold : .medium))
                    .foregroundStyle(active ? Theme.ink : Theme.muted)
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(active ? .isSelected : [])
    }
}

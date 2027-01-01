import SwiftUI

enum AppTab: Hashable {
    case wishlist
    case inventory
    case purgatory
}

struct MainTabView: View {
    @EnvironmentObject private var router: AppRouter
    @EnvironmentObject private var session: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var library: LibraryStore

    init(session: SessionStore) {
        _library = StateObject(wrappedValue: LibraryStore(session: session))
    }

    var body: some View {
        ZStack {
            tabPage(.wishlist) { WishlistView() }
            tabPage(.inventory) { InventoryView() }
            tabPage(.purgatory) { PurgatoryView() }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 0) {
                if let toast = library.toast {
                    ToastView(toast: toast) { library.toast = nil }
                }
                SmplTabBar(selection: $router.tab)
            }
            .animation(.easeInOut(duration: 0.2), value: library.toast?.id)
        }
        .environmentObject(library)
        .sheet(isPresented: $session.showIntroduction) { IntroductionView() }
        // On opening, and on coming back: the share sheet or the web may have added something.
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            router.openKeptLink()
            await library.refresh()
        }
    }

    private func tabPage<Content: View>(_ value: AppTab, @ViewBuilder content: () -> Content) -> some View {
        content()
            .opacity(router.tab == value ? 1 : 0)
            .allowsHitTesting(router.tab == value)
            .accessibilityHidden(router.tab != value)
    }
}

struct SmplTabBar: View {
    /// A screen pushed onto a tab is drawn behind the bar, so it leaves this much room.
    static let height: CGFloat = 60

    @Binding var selection: AppTab

    var body: some View {
        HStack(spacing: 0) {
            tab(.wishlist, title: "Wishlist", icon: "IconHeart", color: Theme.danger)
            tab(.inventory, title: "Inventory", icon: "IconBox", color: Theme.accent)
            tab(.purgatory, title: "Purgatory", icon: "IconFlame", color: Theme.clayMark)
        }
        .padding(.top, 10)
        .padding(.bottom, 8)
        .frame(height: Self.height)
        .background(Theme.card)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(Theme.line)
                .frame(height: 1)
        }
    }

    private func tab(_ value: AppTab, title: String, icon: String, color: Color) -> some View {
        let active = selection == value
        return Button {
            selection = value
        } label: {
            VStack(spacing: 6) {
                if active {
                    Capsule()
                        .fill(color)
                        .frame(width: 28, height: 2)
                } else {
                    Color.clear.frame(width: 28, height: 2)
                }
                SmplIcon(name: icon, size: 30)
                    .foregroundStyle(color)
                    .scaleEffect(active ? 1.06 : 1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 2)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(active ? .isSelected : [])
    }
}

/// A short confirmation above the tab bar, with an optional Undo.
private struct ToastView: View {
    let toast: Toast
    let close: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(toast.message)
                .font(Theme.sans(14))
                .foregroundStyle(Theme.brandFg)
                .lineLimit(2)
            Spacer(minLength: 8)
            if let undo = toast.undo {
                Button("Undo") {
                    close()
                    Task { await undo() }
                }
                .font(Theme.sans(14, weight: .semibold))
                .foregroundStyle(Theme.brandFg)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(Theme.brand)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
        .transition(.move(edge: .bottom).combined(with: .opacity))
        .task(id: toast.id) {
            try? await Task.sleep(for: .seconds(6))
            if !Task.isCancelled { close() }
        }
    }
}

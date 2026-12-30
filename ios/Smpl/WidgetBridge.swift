import WidgetKit

enum WidgetBridge {
    static func update(wishlist: [WishlistItem]) {
        let snapshot = WidgetSnapshot(wishlist: wishlist)
        guard snapshot != WidgetSnapshot.load() else { return }
        snapshot.save()
        WidgetCenter.shared.reloadAllTimelines()
    }

    static func clear() {
        guard WidgetSnapshot.load() != nil else { return }
        WidgetSnapshot.clear()
        WidgetCenter.shared.reloadAllTimelines()
    }
}

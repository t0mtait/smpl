import SwiftUI

struct Toast: Identifiable {
    let id = UUID()
    let message: String
    var undo: (() async -> Void)?
}

/// Everything the tabs show. One copy, so a change in one tab is in all of them.
@MainActor
final class LibraryStore: ObservableObject {
    @Published private(set) var items: [InventoryItem] = []
    @Published private(set) var wishlist: [WishlistItem] = []
    @Published private(set) var categories = CategoryGroup.defaults
    @Published private(set) var hasLoaded = false
    /// Goes up with every change, for screens that load more than this.
    @Published private(set) var revision = 0
    @Published var error: String?
    @Published var toast: Toast?

    let session: SessionStore
    private var api: APIClient { session.api }

    init(session: SessionStore) {
        self.session = session
    }

    func item(_ id: Int) -> InventoryItem? { items.first { $0.id == id } }
    func wish(_ id: Int) -> WishlistItem? { wishlist.first { $0.id == id } }

    func refresh() async {
        let before = revision
        let api = self.api
        do {
            async let items = api.items()
            async let wishlist = api.wishlist()
            async let categories = api.categories()
            let loaded = try await (items, wishlist, categories)
            // Something changed while this was loading, so it may be out of date.
            guard before == revision else { return await refresh() }
            self.items = loaded.0
            self.wishlist = loaded.1.items
            self.categories = loaded.2
            hasLoaded = true
            error = nil
            changed()
        } catch {
            handle(error)
        }
    }

    // MARK: Changes. Each one throws, so a form can show the problem itself.

    func saveItem(id: Int?, _ body: [String: Any]) async throws -> InventoryItem {
        let saved = try await call {
            if let id { return try await self.api.updateItem(id: id, body) }
            return try await self.api.createItem(body)
        }
        put(saved)
        return saved
    }

    func uploadPhoto(itemID: Int, _ photo: PhotoUpload) async throws {
        put(try await call { try await self.api.uploadPhoto(itemID: itemID, photo) })
    }

    // These take one item, or everything selected in a list. If one fails, the
    // ones before it stay changed.

    func moveToPurgatory(_ items: [InventoryItem]) async {
        let moved = await attempt {
            for item in items { self.put(try await self.api.moveToPurgatory(id: item.id)) }
        }
        if moved { await remindersBecameUseful() }
    }

    func keep(_ items: [InventoryItem]) async {
        await attempt {
            for item in items { self.put(try await self.api.keepFromPurgatory(id: item.id)) }
        }
    }

    func offload(_ item: InventoryItem, disposition: Disposition, amount: Double?, notes: String) async throws {
        put(try await call {
            try await self.api.offload(id: item.id, disposition: disposition, amount: amount, date: Formatters.todayLocal(), notes: notes)
        })
    }

    func restore(_ items: [InventoryItem]) async {
        await attempt {
            for item in items { self.put(try await self.api.restoreItem(id: item.id)) }
        }
    }

    func deleteItems(_ items: [InventoryItem]) async {
        await attempt {
            for item in items {
                try await self.api.deleteItem(id: item.id)
                self.items.removeAll { $0.id == item.id }
                self.changed()
            }
            self.toast = Toast(message: "Deleted \(items.map(\.name).summary)")
        }
    }

    @discardableResult
    func saveWish(id: Int?, _ body: [String: Any]) async throws -> WishlistItem {
        let saved = try await call {
            if let id { return try await self.api.updateWishlistItem(id: id, body) }
            return try await self.api.addWishlistItem(body)
        }
        putWish(saved)
        if id == nil { await remindersBecameUseful() }
        return saved
    }

    @discardableResult
    func uploadWishlistPhoto(wishID: Int, _ photo: PhotoUpload) async throws -> WishlistItem {
        let saved = try await call { try await self.api.uploadWishlistPhoto(wishID: wishID, photo) }
        putWish(saved)
        return saved
    }

    func removeWishes(_ wishes: [WishlistItem]) async {
        var removed: [WishlistItem] = []
        await attempt {
            for wish in wishes {
                let response = try await self.api.removeWishlistItem(id: wish.id)
                removed.append(response.deletedItem ?? wish)
                self.wishlist.removeAll { $0.id == wish.id }
                self.changed()
            }
        }
        guard !removed.isEmpty else { return }
        let restorable = removed
        toast = Toast(message: "Removed \(removed.map(\.name).summary)") { [weak self] in
            await self?.restoreWishes(restorable)
        }
    }

    private func restoreWishes(_ wishes: [WishlistItem]) async {
        await attempt {
            for wish in wishes { self.putWish(try await self.api.restoreWishlistItem(wish)) }
        }
    }

    func buy(_ wishes: [WishlistItem]) async {
        await attempt {
            for wish in wishes {
                let bought = try await self.api.convertWishlistItem(id: wish.id, purchasePrice: wish.price)
                self.wishlist.removeAll { $0.id == wish.id }
                self.put(bought)
            }
            self.toast = Toast(message: "Added \(wishes.map(\.name).summary) to inventory")
        }
    }

    func remindersChanged() {
        Notifications.sync(wishlist: wishlist, items: items)
    }

    // MARK: Helpers

    private func remindersBecameUseful() async {
        await Notifications.askIfNeeded()
        remindersChanged()
    }

    private func put(_ item: InventoryItem) {
        if let index = items.firstIndex(where: { $0.id == item.id }) {
            items[index] = item
        } else {
            items.insert(item, at: 0)
        }
        changed()
    }

    private func putWish(_ wish: WishlistItem) {
        if let index = wishlist.firstIndex(where: { $0.id == wish.id }) {
            wishlist[index] = wish
        } else {
            wishlist.insert(wish, at: 0)
        }
        changed()
    }

    private func changed() {
        // A load that ends after sign-out must not bring reminders or the widget back.
        guard session.phase == .signedIn else { return }
        revision += 1
        remindersChanged()
        WidgetBridge.update(wishlist: wishlist)
    }

    @discardableResult
    private func attempt(_ work: () async throws -> Void) async -> Bool {
        do {
            try await work()
            error = nil
            return true
        } catch {
            handle(error)
            return false
        }
    }

    private func call<T>(_ work: () async throws -> T) async throws -> T {
        do {
            return try await work()
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
            throw APIClientError.notSignedIn
        }
    }

    private func handle(_ error: Error) {
        if APIClientError.isCancellation(error) { return }
        if case APIClientError.notSignedIn = error {
            session.handleUnauthorized()
        } else {
            self.error = error.localizedDescription
        }
    }
}

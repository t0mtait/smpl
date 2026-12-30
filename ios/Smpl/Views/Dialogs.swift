import SwiftUI

/// The questions asked before something changes. Put each one on the button that
/// asks it: iOS 26 shows it as a bubble pointing at the view it is attached to.
extension View {
    func purgatoryDialog(_ item: InventoryItem, isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog("Park this in Purgatory?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Move to Purgatory") { Task { await library.moveToPurgatory(item) } }
            Button("Keep here", role: .cancel) {}
        } message: {
            Text("\(item.name) leaves inventory for 30 days. If you do not miss it, you can let it go.")
        }
    }

    func deleteDialog(_ item: InventoryItem, isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog("Delete this item?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { Task { await library.deleteItem(item) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("\(item.name) and its history are removed. You can restore it from Account on the website for 30 days.")
        }
    }

    func skipDialog(_ item: WishlistItem, isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog("Skip this impulse?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Skip — money not spent") { Task { await library.skip(item) } }
            Button("Remove without counting", role: .destructive) { Task { await library.deleteWish(item) } }
            Button("Keep waiting", role: .cancel) {}
        } message: {
            Text("\(item.name) leaves the wishlist. If it has a price, skipping adds that amount to money not spent.")
        }
    }

    func buyDialog(_ item: WishlistItem, isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog("Move this into inventory?", isPresented: isPresented, titleVisibility: .visible) {
            Button("I bought it") { Task { await library.buy(item) } }
            Button("Not yet", role: .cancel) {}
        } message: {
            Text("\(item.name) becomes an owned item. The wishlist price is kept as the purchase price when it was recorded.")
        }
    }
}

extension Binding {
    /// True while this holds `item`. Lets each row of a list own its dialog.
    func holds<Item: Identifiable>(_ item: Item) -> Binding<Bool> where Value == Item? {
        Binding<Bool>(
            get: { wrappedValue?.id == item.id },
            set: { if !$0 { wrappedValue = nil } }
        )
    }
}

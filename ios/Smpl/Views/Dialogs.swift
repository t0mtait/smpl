import SwiftUI

/// The questions asked before something changes. Put each one on the button that
/// asks it: iOS 26 shows it as a bubble pointing at the view it is attached to.
extension View {
    func purgatoryDialog(_ items: [InventoryItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Park this in Purgatory?" : "Park \(items.count) items in Purgatory?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Move to Purgatory") { Task { await library.moveToPurgatory(items) } }
            Button("Keep here", role: .cancel) {}
        } message: {
            Text(items.count == 1
                 ? "\(items[0].name) leaves inventory for 30 days. If you do not miss it, you can let it go."
                 : "They leave inventory for 30 days. If you do not miss them, you can let them go.")
        }
    }

    func deleteDialog(_ items: [InventoryItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Delete this item?" : "Delete \(items.count) items?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { Task { await library.deleteItems(items) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(items.count == 1
                 ? "\(items[0].name) and its history are removed. You can restore it from Account on the website for 30 days."
                 : "They and their history are removed. You can restore them from Account on the website for 30 days.")
        }
    }

    func keepDialog(_ items: [InventoryItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Keep this item?" : "Keep \(items.count) items?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Return to inventory") { Task { await library.keep(items) } }
            Button("Leave in Purgatory", role: .cancel) {}
        }
    }

    func removeDialog(_ items: [WishlistItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Remove from wishlist?" : "Remove \(items.count) items from wishlist?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Remove", role: .destructive) { Task { await library.removeWishes(items) } }
            Button("Cancel", role: .cancel) {}
        }
    }

    func buyDialog(_ items: [WishlistItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Add this to inventory?" : "Add \(items.count) items to inventory?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Add to inventory") { Task { await library.buy(items) } }
            Button("Not yet", role: .cancel) {}
        } message: {
            Text(items.count == 1
                 ? "\(items[0].name) leaves the wishlist. If it has a price, that becomes what you paid."
                 : "They leave the wishlist. Any recorded price becomes what you paid.")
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

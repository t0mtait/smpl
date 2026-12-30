import SwiftUI

/// The questions asked before something changes. Put each one on the button that
/// asks it: iOS 26 shows it as a bubble pointing at the view it is attached to.
/// They have no small print, because the system draws it in a grey that is hard to read.
extension View {
    func purgatoryDialog(_ items: [InventoryItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog(items.count == 1 ? "Park this in Purgatory?" : "Park \(items.count) items in Purgatory?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Move to Purgatory") { Task { await library.moveToPurgatory(items) } }
            Button("Keep here", role: .cancel) {}
        }
    }

    func deleteDialog(_ items: [InventoryItem], isPresented: Binding<Bool>, library: LibraryStore) -> some View {
        confirmationDialog((items.count == 1 ? "Delete this item?" : "Delete \(items.count) items?") + " You can restore from the website for 30 days.", isPresented: isPresented, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { Task { await library.deleteItems(items) } }
            Button("Cancel", role: .cancel) {}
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

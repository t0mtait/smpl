import SwiftUI

/// Everything that has left, newest first.
struct OffloadedView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore

    @State private var selection: Set<Int> = []
    @State private var opened: Int?
    @State private var confirmDelete = false

    private var items: [InventoryItem] {
        library.items.filter(\.isOffloaded).sorted {
            ($0.offloadedDate ?? "", $0.id) > ($1.offloadedDate ?? "", $1.id)
        }
    }

    private var chosen: [InventoryItem] { items.filter { selection.contains($0.id) } }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if items.isEmpty {
                    EmptyState(title: "Nothing has left yet", message: "Items you sell, donate or throw away are listed here.")
                }
                ForEach(items) { item in
                    SelectableRow(id: item.id, selection: $selection) {
                        opened = item.id
                    } content: {
                        row(item)
                    }
                    if item.id != items.last?.id {
                        Divider().overlay(Theme.lineSoft)
                    }
                }
            }
            .background(items.isEmpty ? Color.clear : Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .padding(16)
        }
        .refreshable { await library.refresh() }
        .smplScreen()
        .navigationTitle(selection.isEmpty ? "Offloaded" : "\(selection.count) selected")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(!selection.isEmpty)
        .toolbar {
            if !selection.isEmpty {
                SelectionToolbar(selection: $selection, visible: items.map(\.id))
            }
        }
        .navigationDestination(item: $opened) { ItemDetailView(itemID: $0) }
        .selectionBar($selection, visible: items.map(\.id)) {
            SelectionButton(title: "Restore", icon: "IconUndo", color: Theme.accent, background: Theme.accentSoft) {
                let items = chosen
                Task { await library.restore(items) }
            }
            SelectionButton(title: "Delete", icon: "IconTrash", color: Theme.danger, background: Theme.dangerSoft) {
                confirmDelete = true
            }
            .deleteDialog(chosen, isPresented: $confirmDelete, library: library)
        }
        .safeAreaPadding(.bottom, SmplTabBar.height)
    }

    private func row(_ item: InventoryItem) -> some View {
        HStack(alignment: .top, spacing: 12) {
            ItemPhotoView(photoPath: item.photoPath)
            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .font(Theme.sans(16, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(2)
                Text("\(item.outcomeLabel ?? "Offloaded") · \(Formatters.displayDate(item.offloadedDate))")
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 8)
            // Only a sale has an amount. One that was never recorded is a dash, not $0.
            if item.status == "sold" {
                MoneyText(value: item.disposalAmount, currency: session.currency)
            }
        }
        .padding(12)
    }
}

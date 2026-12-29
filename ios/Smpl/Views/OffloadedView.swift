import SwiftUI

/// Everything that has left, newest first.
struct OffloadedView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore

    private var items: [InventoryItem] {
        library.items.filter(\.isOffloaded).sorted {
            ($0.offloadedDate ?? "", $0.id) > ($1.offloadedDate ?? "", $1.id)
        }
    }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                if items.isEmpty {
                    EmptyState(title: "Nothing has left yet", message: "Items you sell, donate or throw away are listed here.")
                }
                ForEach(items) { item in
                    NavigationLink {
                        ItemDetailView(itemID: item.id)
                    } label: {
                        row(item)
                    }
                    .buttonStyle(.plain)
                    .contextMenu {
                        Button("Restore to inventory") {
                            Task { await library.restore(item) }
                        }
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
        .navigationTitle("Offloaded")
        .navigationBarTitleDisplayMode(.inline)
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
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

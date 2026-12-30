import SwiftUI

struct ItemDetailView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @Environment(\.dismiss) private var dismiss
    let itemID: Int

    @State private var editing = false
    @State private var confirmPurgatory = false
    @State private var confirmDelete = false
    @State private var lettingGo = false
    @State private var showPhoto = false

    var body: some View {
        // Always the current item, so an action here shows at once.
        Group {
            if let item = library.item(itemID) {
                content(item)
            } else {
                EmptyState(title: "Not here any more", message: "This item was deleted.")
                    .smplScreen()
            }
        }
        .onChange(of: library.item(itemID) == nil) { _, gone in
            if gone { dismiss() }
        }
    }

    private func content(_ item: InventoryItem) -> some View {
        ScrollView {
            VStack(spacing: 16) {
                if let error = library.error {
                    ErrorBanner(message: error)
                }
                if let path = item.photoPath, !path.isEmpty {
                    Button { showPhoto = true } label: {
                        PhotoView(path: path, size: .full, contentMode: .fill)
                            .frame(maxWidth: .infinity)
                            .frame(height: 280)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Photo of \(item.name)")
                    .accessibilityHint("Shows it full screen")
                    .fullScreenCover(isPresented: $showPhoto) { FullPhotoView(path: path, name: item.name) }
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(item.name)
                        .font(Theme.display(24))
                        .foregroundStyle(Theme.ink)
                    if !item.brand.isEmpty {
                        Text(item.brand)
                            .font(Theme.sans(13))
                            .foregroundStyle(Theme.muted)
                    }
                    CategoryTag(category: item.category, subcategory: item.subcategory)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .smplCard()

                facts(item)

                if !item.description.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("NOTES")
                            .font(Theme.sans(11, weight: .semibold))
                            .tracking(1.2)
                            .foregroundStyle(Theme.muted)
                        Text(item.description)
                            .font(Theme.sans(14))
                            .foregroundStyle(Theme.inkSoft)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .smplCard()
                }

                actions(item)
            }
            .padding(16)
        }
        .refreshable { await library.refresh() }
        .smplScreen()
        .navigationTitle(item.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { editing = true }
                    .font(Theme.sans(15, weight: .medium))
            }
        }
        .sheet(isPresented: $editing) { ItemFormView(item: item) }
        .sheet(isPresented: $lettingGo) { LetGoSheet(item: item) }
    }

    private func facts(_ item: InventoryItem) -> some View {
        VStack(spacing: 0) {
            if let outcome = item.outcomeLabel {
                labeled("Left", outcome)
                labeled("Date", Formatters.displayDate(item.offloadedDate))
                if item.status == "sold" {
                    labeled("Sold for", Formatters.money(item.disposalAmount, currency: session.currency))
                }
            }
            labeled("Quality", InventoryQualityFilter.describe(item.quality))
            labeled("Location", item.location.isEmpty ? "—" : item.location)
            labeled("Acquired", Formatters.displayDate(item.purchaseDate))
            labeled("Paid", Formatters.money(item.purchasePrice, currency: session.currency))
            labeled("Value", Formatters.money(item.currentValue, currency: session.currency))
            if let used = item.lastUsedAt, !used.isEmpty {
                labeled("Last used", Formatters.displayDate(used))
            }
            if item.isPurgatory {
                labeled("In Purgatory since", Formatters.displayDate(item.purgatoryDate))
            }
        }
        .smplCard()
    }

    @ViewBuilder
    private func actions(_ item: InventoryItem) -> some View {
        if item.isOwned {
            action("Move to Purgatory", icon: "IconFlame", color: Theme.clay, background: Theme.claySoft) {
                confirmPurgatory = true
            }
            .purgatoryDialog(item, isPresented: $confirmPurgatory, library: library)
        } else if item.isPurgatory {
            HStack(spacing: 12) {
                action("Keep", icon: "IconUndo", color: Theme.accent, background: Theme.accentSoft) {
                    Task { await library.keep(item) }
                }
                action("Let go", icon: "IconTrash", color: Theme.clay, background: Theme.claySoft) {
                    lettingGo = true
                }
            }
        } else if item.isOffloaded {
            action("Restore to inventory", icon: "IconUndo", color: Theme.accent, background: Theme.accentSoft) {
                Task { await library.restore(item) }
            }
        }
        action("Delete item", icon: "IconTrash", color: Theme.danger, background: Theme.dangerSoft) {
            confirmDelete = true
        }
        .deleteDialog(item, isPresented: $confirmDelete, library: library)
    }

    private func action(_ title: String, icon: String, color: Color, background: Color, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            HStack(spacing: 8) {
                SmplIcon(name: icon, size: 16)
                Text(title)
                    .font(Theme.sans(15, weight: .medium))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .foregroundStyle(color)
            .background(background)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func labeled(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title)
                .font(Theme.sans(13))
                .foregroundStyle(Theme.muted)
            Spacer()
            Text(value)
                .font(Theme.sans(13, weight: .medium))
                .foregroundStyle(Theme.ink)
        }
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }
}

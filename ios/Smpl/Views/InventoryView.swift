import SwiftUI

struct InventoryView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var items: [InventoryItem] = []
    @State private var query = ""
    @State private var error: String?
    @State private var loading = true
    @State private var pendingPurgatory: InventoryItem?

    private var owned: [InventoryItem] {
        items.filter(\.isOwned).filter { item in
            query.isEmpty
                || item.name.localizedCaseInsensitiveContains(query)
                || item.location.localizedCaseInsensitiveContains(query)
                || item.category.localizedCaseInsensitiveContains(query)
                || item.brand.localizedCaseInsensitiveContains(query)
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if loading && items.isEmpty {
                    ProgressView().tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    List {
                        if let error {
                            Section {
                                ErrorBanner(message: error)
                                    .listRowBackground(Color.clear)
                                    .listRowInsets(EdgeInsets())
                            }
                        }

                        Section {
                            Text("\(owned.count) owned")
                                .font(.footnote)
                                .foregroundStyle(Theme.muted)
                                .listRowBackground(Color.clear)
                        }

                        if owned.isEmpty {
                            Section {
                                EmptyState(
                                    title: query.isEmpty ? "Nothing owned yet" : "No matches",
                                    message: query.isEmpty
                                        ? "Items you buy on purpose land here. Wishlist purchases show up after the cooldown."
                                        : "Try a different name, place, or category."
                                )
                                .listRowBackground(Color.clear)
                            }
                        } else {
                            Section {
                                ForEach(owned) { item in
                                    NavigationLink(value: item) {
                                        InventoryRow(item: item, currency: session.currency)
                                    }
                                    .listRowBackground(Theme.card)
                                    .swipeActions {
                                        Button("Purgatory") { pendingPurgatory = item }
                                            .tint(Theme.clay)
                                    }
                                }
                            }
                        }
                    }
                    .scrollContentBackground(.hidden)
                    .searchable(text: $query, prompt: "Search inventory")
                    .refreshable { await load() }
                }
            }
            .paperBackground()
            .navigationTitle("Inventory")
            .navigationDestination(for: InventoryItem.self) { item in
                ItemDetailView(item: item, currency: session.currency) {
                    pendingPurgatory = item
                }
            }
            .confirmationDialog("Park this in Purgatory?", isPresented: Binding(
                get: { pendingPurgatory != nil },
                set: { if !$0 { pendingPurgatory = nil } }
            ), titleVisibility: .visible) {
                Button("Move to Purgatory") {
                    if let item = pendingPurgatory {
                        Task { await move(item) }
                    }
                }
                Button("Keep here", role: .cancel) { pendingPurgatory = nil }
            } message: {
                Text(pendingPurgatory.map { "\($0.name) leaves inventory for 30 days. If you do not miss it, you can let it go." } ?? "")
            }
            .task { await load() }
            .onAppear { Task { await load() } }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            items = try await session.api.items()
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func move(_ item: InventoryItem) async {
        pendingPurgatory = nil
        do {
            _ = try await session.api.moveToPurgatory(id: item.id)
            await load()
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct InventoryRow: View {
    let item: InventoryItem
    let currency: String

    var body: some View {
        HStack(spacing: 12) {
            ItemPhotoView(photoPath: item.photoPath)
            VStack(alignment: .leading, spacing: 4) {
                Text(item.name)
                    .font(.body.weight(.medium))
                    .foregroundStyle(Theme.ink)
                HStack(spacing: 8) {
                    CategoryChip(category: item.category)
                    if !item.location.isEmpty {
                        Text(item.location)
                            .font(.caption)
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }
                }
            }
            Spacer()
            MoneyText(value: item.currentValue, currency: currency)
        }
        .padding(.vertical, 2)
    }
}

struct ItemDetailView: View {
    let item: InventoryItem
    let currency: String
    var onMoveToPurgatory: (() -> Void)?

    var body: some View {
        List {
            Section {
                HStack(spacing: 14) {
                    ItemPhotoView(photoPath: item.photoPath)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.name)
                            .font(.system(.title3, design: .serif))
                        if !item.brand.isEmpty {
                            Text(item.brand)
                                .foregroundStyle(Theme.muted)
                        }
                    }
                }
                .listRowBackground(Theme.card)
            }

            Section("Details") {
                labeled("Category", Formatters.category(item.category))
                if !item.subcategory.isEmpty { labeled("Type", item.subcategory) }
                labeled("Location", item.location.isEmpty ? "—" : item.location)
                labeled("Acquired", Formatters.displayDate(item.purchaseDate))
                labeled("Paid", Formatters.money(item.purchasePrice, currency: currency))
                labeled("Value", Formatters.money(item.currentValue, currency: currency))
                if item.isPurgatory {
                    labeled("In Purgatory since", Formatters.displayDate(item.purgatoryDate))
                }
            }
            .listRowBackground(Theme.card)

            if !item.description.isEmpty {
                Section("Notes") {
                    Text(item.description)
                        .foregroundStyle(Theme.inkSoft)
                }
                .listRowBackground(Theme.card)
            }

            if item.isOwned, let onMoveToPurgatory {
                Section {
                    Button("Move to Purgatory", action: onMoveToPurgatory)
                        .foregroundStyle(Theme.clay)
                }
                .listRowBackground(Theme.card)
            }
        }
        .scrollContentBackground(.hidden)
        .paperBackground()
        .navigationTitle(item.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func labeled(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title).foregroundStyle(Theme.muted)
            Spacer()
            Text(value).foregroundStyle(Theme.ink)
        }
    }
}

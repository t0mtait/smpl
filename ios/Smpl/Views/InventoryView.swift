import SwiftUI

enum InventorySortKey: String, CaseIterable, Identifiable {
    case name, category, value, acquired, added

    var id: String { rawValue }

    var label: String {
        switch self {
        case .name: return "Name"
        case .category: return "Category"
        case .value: return "Value"
        case .acquired: return "Acquired"
        case .added: return "Added"
        }
    }

    var defaultAscending: Bool {
        switch self {
        case .name, .category: return true
        case .value, .acquired, .added: return false
        }
    }

    func directionLabel(ascending: Bool) -> String {
        switch self {
        case .name, .category:
            return ascending ? "A to Z" : "Z to A"
        case .value:
            return ascending ? "Low to high" : "High to low"
        case .acquired, .added:
            return ascending ? "Oldest first" : "Newest first"
        }
    }
}

enum InventoryUsageFilter: String, CaseIterable, Identifiable {
    case all, heavy, occasional, rare

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: return "All usage"
        case .heavy: return "Heavy use"
        case .occasional: return "Occasional"
        case .rare: return "Rare / never"
        }
    }

    func matches(_ item: InventoryItem) -> Bool {
        switch self {
        case .all:
            return true
        case .heavy:
            return item.useFrequency == "daily" || item.useFrequency == "weekly"
        case .occasional:
            return item.useFrequency == "monthly" || item.useFrequency == "seasonal" || item.useFrequency == "unknown"
        case .rare:
            return item.useFrequency == "rare" || item.useFrequency == "never"
        }
    }
}

struct InventoryView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var items: [InventoryItem] = []
    @State private var query = ""
    @State private var categoryFilter = "all"
    @State private var usageFilter: InventoryUsageFilter = .all
    @State private var sortKey: InventorySortKey = .acquired
    @State private var sortAscending = false
    @State private var error: String?
    @State private var loading = true
    @State private var pendingPurgatory: InventoryItem?

    private var ownedAll: [InventoryItem] {
        items.filter(\.isOwned)
    }

    private var categories: [String] {
        Array(Set(ownedAll.map(\.category))).sorted()
    }

    private var owned: [InventoryItem] {
        let filtered = ownedAll.filter { item in
            let matchesQuery = query.isEmpty
                || item.name.localizedCaseInsensitiveContains(query)
                || item.location.localizedCaseInsensitiveContains(query)
                || item.category.localizedCaseInsensitiveContains(query)
                || item.brand.localizedCaseInsensitiveContains(query)
            let matchesCategory = categoryFilter == "all" || item.category == categoryFilter
            return matchesQuery && matchesCategory && usageFilter.matches(item)
        }
        return filtered.sorted(by: compare)
    }

    private var filtersActive: Bool {
        categoryFilter != "all" || usageFilter != .all
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if !ownedAll.isEmpty {
                    filterChips
                }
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
                                HStack {
                                    Text(countLabel)
                                        .font(.footnote)
                                        .foregroundStyle(Theme.muted)
                                    Spacer()
                                    if filtersActive {
                                        Button("Clear filters") {
                                            categoryFilter = "all"
                                            usageFilter = .all
                                        }
                                        .font(.footnote)
                                    }
                                }
                                .listRowBackground(Color.clear)
                            }

                            if owned.isEmpty {
                                Section {
                                    EmptyState(
                                        title: ownedAll.isEmpty ? "Nothing owned yet" : "No matches",
                                        message: ownedAll.isEmpty
                                            ? "Items you buy on purpose land here. Wishlist purchases show up after the cooldown."
                                            : "Try a different name, category, or usage filter."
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
                        .refreshable { await load() }
                    }
                }
            }
            .paperBackground()
            .navigationTitle("Inventory")
            .searchable(
                text: $query,
                placement: .navigationBarDrawer(displayMode: .always),
                prompt: "Search inventory"
            )
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Section("Sort") {
                            ForEach(InventorySortKey.allCases) { key in
                                Button {
                                    if sortKey == key {
                                        sortAscending.toggle()
                                    } else {
                                        sortKey = key
                                        sortAscending = key.defaultAscending
                                    }
                                } label: {
                                    if sortKey == key {
                                        Label(
                                            "\(key.label) · \(key.directionLabel(ascending: sortAscending))",
                                            systemImage: sortAscending ? "arrow.up" : "arrow.down"
                                        )
                                    } else {
                                        Text(key.label)
                                    }
                                }
                            }
                        }
                        Section("Usage") {
                            ForEach(InventoryUsageFilter.allCases) { filter in
                                Button {
                                    usageFilter = filter
                                } label: {
                                    if usageFilter == filter {
                                        Label(filter.label, systemImage: "checkmark")
                                    } else {
                                        Text(filter.label)
                                    }
                                }
                            }
                        }
                    } label: {
                        Image(systemName: "arrow.up.arrow.down")
                    }
                    .accessibilityLabel("Sort inventory")
                }
            }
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

    private var filterChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("All", selected: categoryFilter == "all") { categoryFilter = "all" }
                ForEach(categories, id: \.self) { category in
                    chip(Formatters.category(category), selected: categoryFilter == category) {
                        categoryFilter = category
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }

    private func chip(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.medium))
                .foregroundStyle(selected ? Theme.brandFg : Theme.inkSoft)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(selected ? Theme.brand : Theme.wash)
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private var countLabel: String {
        let sort = "sorted by \(sortKey.label.lowercased())"
        if owned.count == ownedAll.count {
            return "\(owned.count) owned · \(sort)"
        }
        return "\(owned.count) of \(ownedAll.count) owned · \(sort)"
    }

    private func compare(_ lhs: InventoryItem, _ rhs: InventoryItem) -> Bool {
        let result: ComparisonResult
        switch sortKey {
        case .name:
            result = lhs.name.localizedCaseInsensitiveCompare(rhs.name)
        case .category:
            result = lhs.category.localizedCaseInsensitiveCompare(rhs.category)
        case .value:
            result = compareOptionalNumber(lhs.currentValue, rhs.currentValue)
        case .acquired:
            result = compareOptionalDate(lhs.purchaseDate, rhs.purchaseDate)
        case .added:
            result = lhs.createdAt.localizedStandardCompare(rhs.createdAt)
        }
        if result == .orderedSame {
            let name = lhs.name.localizedCaseInsensitiveCompare(rhs.name)
            if name == .orderedSame { return lhs.id < rhs.id }
            return name == .orderedAscending
        }
        return sortAscending ? result == .orderedAscending : result == .orderedDescending
    }

    /// Unknown values sort last in both directions, matching the web inventory.
    private func compareOptionalNumber(_ lhs: Double?, _ rhs: Double?) -> ComparisonResult {
        switch (lhs, rhs) {
        case (nil, nil): return .orderedSame
        case (nil, _): return sortAscending ? .orderedDescending : .orderedAscending
        case (_, nil): return sortAscending ? .orderedAscending : .orderedDescending
        case let (l?, r?):
            if l == r { return .orderedSame }
            return l < r ? .orderedAscending : .orderedDescending
        }
    }

    private func compareOptionalDate(_ lhs: String?, _ rhs: String?) -> ComparisonResult {
        switch (lhs, rhs) {
        case (nil, nil), ("", ""): return .orderedSame
        case (nil, _), ("", _): return sortAscending ? .orderedDescending : .orderedAscending
        case (_, nil), (_, ""): return sortAscending ? .orderedAscending : .orderedDescending
        case let (l?, r?):
            return l.localizedStandardCompare(r)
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

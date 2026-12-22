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
    @State private var filtersExpanded = true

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
                || item.subcategory.localizedCaseInsensitiveContains(query)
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
                searchBar
                if filtersExpanded && !ownedAll.isEmpty {
                    filterChips
                }
                Group {
                    if loading && items.isEmpty {
                        ProgressView().tint(Theme.accent)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        ScrollView {
                            LazyVStack(spacing: 0) {
                                if let error {
                                    ErrorBanner(message: error)
                                        .padding(.horizontal, 16)
                                        .padding(.top, 12)
                                }

                                HStack {
                                    Text(countLabel)
                                        .font(Theme.sans(12))
                                        .foregroundStyle(Theme.muted)
                                    Spacer()
                                    if filtersActive {
                                        Button("Clear filters") {
                                            categoryFilter = "all"
                                            usageFilter = .all
                                        }
                                        .font(Theme.sans(12, weight: .medium))
                                        .foregroundStyle(Theme.accent)
                                    }
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 10)

                                if owned.isEmpty {
                                    EmptyState(
                                        title: ownedAll.isEmpty ? "Nothing owned yet" : "No matches",
                                        message: ownedAll.isEmpty
                                            ? "Items you buy on purpose land here. Wishlist purchases show up after the cooldown."
                                            : "Try a different name, category, or usage filter."
                                    )
                                } else {
                                    VStack(spacing: 0) {
                                        ForEach(owned) { item in
                                            NavigationLink(value: item) {
                                                InventoryRow(item: item, currency: session.currency)
                                            }
                                            .buttonStyle(.plain)
                                            .contextMenu {
                                                Button("Move to Purgatory") { pendingPurgatory = item }
                                            }
                                            if item.id != owned.last?.id {
                                                Divider().overlay(Theme.lineSoft)
                                            }
                                        }
                                    }
                                    .background(Theme.card)
                                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                                            .stroke(Theme.line, lineWidth: 1)
                                    )
                                    .padding(.horizontal, 16)
                                    .padding(.bottom, 36)
                                }
                            }
                        }
                        .refreshable { await load() }
                    }
                }
            }
            .smplScreen()
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Inventory")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        withAnimation(.easeInOut(duration: 0.2)) {
                            filtersExpanded.toggle()
                        }
                    } label: {
                        SmplIcon(name: "IconFilter", size: 20)
                            .foregroundStyle(filtersExpanded || filtersActive ? Theme.accent : Theme.ink)
                    }
                    .accessibilityLabel(filtersExpanded ? "Hide filters" : "Show filters")
                }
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
                        SmplIcon(name: "IconSort", size: 20)
                            .foregroundStyle(Theme.ink)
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

    private var searchBar: some View {
        HStack(spacing: 8) {
            SmplIcon(name: "IconSearch", size: 16)
                .foregroundStyle(Theme.muted)
            TextField("Search inventory", text: $query)
                .font(Theme.sans(15))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button {
                    query = ""
                } label: {
                    Text("Clear")
                        .font(Theme.sans(12, weight: .medium))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Theme.card)
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(Theme.line, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    private var filterChips: some View {
        VStack(alignment: .leading, spacing: 8) {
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
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(InventoryUsageFilter.allCases) { filter in
                        chip(filter.label, selected: usageFilter == filter) {
                            usageFilter = filter
                        }
                    }
                }
                .padding(.horizontal, 16)
            }
        }
        .padding(.vertical, 8)
    }

    private func chip(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(Theme.sans(12, weight: .medium))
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
            if APIClientError.isCancellation(error) { return }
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
        HStack(alignment: .top, spacing: 12) {
            ItemPhotoView(photoPath: item.photoPath)
            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .font(Theme.sans(18, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(2)
                if !item.brand.isEmpty {
                    Text(item.brand)
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.muted)
                        .lineLimit(1)
                }
                CategoryTag(category: item.category, subcategory: item.subcategory)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 8) {
                MoneyText(value: item.currentValue, currency: currency)
                SmplIcon(name: "IconChevronRight", size: 14)
                    .foregroundStyle(Theme.muted)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }
}

struct ItemDetailView: View {
    let item: InventoryItem
    let currency: String
    var onMoveToPurgatory: (() -> Void)?

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                HStack(spacing: 14) {
                    ItemPhotoView(photoPath: item.photoPath)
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
                    Spacer()
                }
                .smplCard()

                VStack(spacing: 0) {
                    labeled("Category", Formatters.category(item.category))
                    if !item.subcategory.isEmpty { labeled("Subcategory", item.subcategory) }
                    labeled("Location", item.location.isEmpty ? "—" : item.location)
                    labeled("Acquired", Formatters.displayDate(item.purchaseDate))
                    labeled("Paid", Formatters.money(item.purchasePrice, currency: currency))
                    labeled("Value", Formatters.money(item.currentValue, currency: currency))
                    if item.isPurgatory {
                        labeled("In Purgatory since", Formatters.displayDate(item.purgatoryDate))
                    }
                }
                .smplCard()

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

                if item.isOwned, let onMoveToPurgatory {
                    Button(action: onMoveToPurgatory) {
                        HStack(spacing: 8) {
                            SmplIcon(name: "IconFlame", size: 16)
                            Text("Move to Purgatory")
                                .font(Theme.sans(15, weight: .medium))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .foregroundStyle(Theme.clay)
                        .background(Theme.claySoft)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .smplScreen()
        .navigationTitle(item.name)
        .navigationBarTitleDisplayMode(.inline)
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
    }
}

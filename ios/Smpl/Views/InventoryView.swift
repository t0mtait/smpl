import SwiftUI

struct InventoryView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @State private var query = ""
    @State private var categoryFilter = "all"
    @State private var usageFilter: InventoryUsageFilter = .all
    @State private var qualityFilter: InventoryQualityFilter = .all
    @State private var sortKey: InventorySortKey = .acquired
    @State private var sortAscending = false
    @State private var pendingPurgatory: InventoryItem?
    @State private var showAdd = false
    @State private var filtersExpanded = true

    private var ownedAll: [InventoryItem] {
        library.items.filter(\.isOwned)
    }

    private var categories: [String] {
        Array(Set(ownedAll.map(\.category))).sorted()
    }

    private var owned: [InventoryItem] {
        InventoryFilter.apply(
            items: ownedAll,
            query: query,
            category: categoryFilter,
            usage: usageFilter,
            quality: qualityFilter,
            sortKey: sortKey,
            ascending: sortAscending
        )
    }

    private var filtersActive: Bool {
        categoryFilter != "all" || usageFilter != .all || qualityFilter != .all
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                searchBar
                if filtersExpanded && !ownedAll.isEmpty {
                    filterChips
                }
                Group {
                    if !library.hasLoaded && library.error == nil {
                        ProgressView().tint(Theme.accent)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        ScrollView {
                            LazyVStack(spacing: 0) {
                                if let error = library.error {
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
                                            qualityFilter = .all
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
                                            ? "Add something you own, or buy something from your wishlist."
                                            : "Try a different search or filter."
                                    )
                                } else {
                                    VStack(spacing: 0) {
                                        ForEach(owned) { item in
                                            NavigationLink(value: item.id) {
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
                        .refreshable { await library.refresh() }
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
                ToolbarItemGroup(placement: .topBarTrailing) {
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
                        Section("Quality") {
                            ForEach(InventoryQualityFilter.allCases) { filter in
                                Button {
                                    qualityFilter = filter
                                } label: {
                                    if qualityFilter == filter {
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
                    Button {
                        showAdd = true
                    } label: {
                        SmplIcon(name: "IconPlus", size: 20)
                            .foregroundStyle(Theme.ink)
                    }
                    .accessibilityLabel("Add an item")
                }
            }
            .navigationDestination(for: Int.self) { ItemDetailView(itemID: $0) }
            .sheet(isPresented: $showAdd) { ItemFormView(item: nil) }
            .confirmationDialog("Park this in Purgatory?", isPresented: Binding(
                get: { pendingPurgatory != nil },
                set: { if !$0 { pendingPurgatory = nil } }
            ), titleVisibility: .visible) {
                Button("Move to Purgatory") {
                    if let item = pendingPurgatory {
                        Task { await library.moveToPurgatory(item) }
                    }
                }
                Button("Keep here", role: .cancel) { pendingPurgatory = nil }
            } message: {
                Text(pendingPurgatory.map { "\($0.name) leaves inventory for 30 days. If you do not miss it, you can let it go." } ?? "")
            }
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
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(InventoryQualityFilter.allCases) { filter in
                        chip(filter.label, selected: qualityFilter == filter) {
                            qualityFilter = filter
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

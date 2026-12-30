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
    @State private var selection: Set<Int> = []
    @State private var opened: Int?
    @State private var confirmPurgatory = false
    @State private var confirmDelete = false
    @State private var showAdd = false
    @State private var filtersExpanded = false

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

    private var chosen: [InventoryItem] { owned.filter { selection.contains($0.id) } }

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
                                            SelectableRow(id: item.id, selection: $selection) {
                                                opened = item.id
                                            } content: {
                                                InventoryRow(item: item, currency: session.currency)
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
                    Text(selection.isEmpty ? "Inventory" : "\(selection.count) selected")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
                if selection.isEmpty {
                    ProfileButton()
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
                } else {
                    SelectionToolbar(selection: $selection, visible: owned.map(\.id))
                }
            }
            .navigationDestination(item: $opened) { ItemDetailView(itemID: $0) }
            .sheet(isPresented: $showAdd) { ItemFormView(item: nil) }
        }
        .selectionBar($selection, visible: owned.map(\.id)) {
            SelectionButton(title: "Move to Purgatory", icon: "IconFlame", color: Theme.clay, background: Theme.claySoft) {
                confirmPurgatory = true
            }
            .purgatoryDialog(chosen, isPresented: $confirmPurgatory, library: library)
            SelectionButton(title: "Delete", icon: "IconTrash", color: Theme.danger, background: Theme.dangerSoft) {
                confirmDelete = true
            }
            .deleteDialog(chosen, isPresented: $confirmDelete, library: library)
        }
    }

    private var searchBar: some View {
        HStack(spacing: 8) {
            searchField
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    filtersExpanded.toggle()
                }
            } label: {
                SmplIcon(name: "IconFilter", size: 18)
                    .foregroundStyle(filtersExpanded || filtersActive ? Theme.accent : Theme.ink)
                    .frame(width: 42, height: 42)
                    .background(Theme.card)
                    .overlay(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(filtersExpanded ? "Hide filters" : "Show filters")
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 4)
    }

    private var searchField: some View {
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

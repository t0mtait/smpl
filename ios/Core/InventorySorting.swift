import Foundation

enum InventorySortKey: String, CaseIterable, Identifiable {
    case name, category, value, acquired, added

    var id: String { rawValue }

    var label: String {
        switch self {
        case .name: return "Name"
        case .category: return "Category"
        case .value: return "Value"
        case .acquired: return "Date acquired"
        case .added: return "Date added"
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

enum InventoryQualityFilter: String, CaseIterable, Identifiable {
    case all, high, medium, low, unrated

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: return "All quality"
        case .high: return "High"
        case .medium: return "Medium"
        case .low: return "Low"
        case .unrated: return "Not rated"
        }
    }

    func matches(_ item: InventoryItem) -> Bool {
        self == .all || self == Self.rating(item.quality)
    }

    /// How an item's quality is shown. A word the filter does not know is shown as it is.
    static func describe(_ quality: String) -> String {
        let known = rating(quality)
        guard known == .unrated else { return known.label }
        let text = quality.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? "—" : text
    }

    /// Reads the same words as `qualityRank` on the web: imported items may say "Top" or "Budget".
    private static func rating(_ quality: String) -> InventoryQualityFilter {
        switch quality.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "high", "top": return .high
        case "medium", "med": return .medium
        case "low", "budget": return .low
        default: return .unrated
        }
    }
}

enum InventoryFilter {
    static func apply(
        items: [InventoryItem],
        query: String = "",
        category: String = "all",
        usage: InventoryUsageFilter = .all,
        quality: InventoryQualityFilter = .all,
        sortKey: InventorySortKey = .acquired,
        ascending: Bool = false
    ) -> [InventoryItem] {
        let trimmedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let filtered = items.filter { item in
            let matchesQuery = trimmedQuery.isEmpty
                || item.name.localizedCaseInsensitiveContains(trimmedQuery)
                || item.location.localizedCaseInsensitiveContains(trimmedQuery)
                || item.category.localizedCaseInsensitiveContains(trimmedQuery)
                || item.subcategory.localizedCaseInsensitiveContains(trimmedQuery)
                || item.brand.localizedCaseInsensitiveContains(trimmedQuery)
            let matchesCategory = category == "all" || item.category == category
            return matchesQuery && matchesCategory && usage.matches(item) && quality.matches(item)
        }
        return filtered.sorted { compare($0, $1, sortKey: sortKey, ascending: ascending) }
    }

    private static func compare(
        _ lhs: InventoryItem,
        _ rhs: InventoryItem,
        sortKey: InventorySortKey,
        ascending: Bool
    ) -> Bool {
        let result: ComparisonResult
        switch sortKey {
        case .name:
            result = lhs.name.localizedCaseInsensitiveCompare(rhs.name)
        case .category:
            result = lhs.category.localizedCaseInsensitiveCompare(rhs.category)
        case .value:
            result = compareOptionalNumber(lhs.currentValue, rhs.currentValue, ascending: ascending)
        case .acquired:
            result = compareOptionalDate(lhs.purchaseDate, rhs.purchaseDate, ascending: ascending)
        case .added:
            result = lhs.createdAt.localizedStandardCompare(rhs.createdAt)
        }
        if result == .orderedSame {
            let name = lhs.name.localizedCaseInsensitiveCompare(rhs.name)
            if name == .orderedSame { return lhs.id < rhs.id }
            return name == .orderedAscending
        }
        return ascending ? result == .orderedAscending : result == .orderedDescending
    }

    /// Unknown values sort last in both directions, matching the web inventory.
    private static func compareOptionalNumber(_ lhs: Double?, _ rhs: Double?, ascending: Bool) -> ComparisonResult {
        switch (lhs, rhs) {
        case (nil, nil): return .orderedSame
        case (nil, _): return ascending ? .orderedDescending : .orderedAscending
        case (_, nil): return ascending ? .orderedAscending : .orderedDescending
        case let (l?, r?):
            if l == r { return .orderedSame }
            return l < r ? .orderedAscending : .orderedDescending
        }
    }

    private static func compareOptionalDate(_ lhs: String?, _ rhs: String?, ascending: Bool) -> ComparisonResult {
        switch (lhs, rhs) {
        case (nil, nil), ("", ""): return .orderedSame
        case (nil, _), ("", _): return ascending ? .orderedDescending : .orderedAscending
        case (_, nil), (_, ""): return ascending ? .orderedAscending : .orderedDescending
        case let (l?, r?):
            return l.localizedStandardCompare(r)
        }
    }
}

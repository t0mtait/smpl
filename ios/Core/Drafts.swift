import Foundation

struct DraftError: LocalizedError, Equatable {
    let message: String
    var errorDescription: String? { message }
}

/// A quarter and year, the way smpl records when something was bought.
struct QuarterYear: Equatable {
    var quarter: Int?
    var year: Int?

    init(quarter: Int? = nil, year: Int? = nil) {
        self.quarter = quarter
        self.year = year
    }

    init(date: String?) {
        guard let bits = date?.prefix(10).split(separator: "-"), bits.count == 3,
              let y = Int(bits[0]), let m = Int(bits[1]), (1...12).contains(m) else { return }
        quarter = (m + 2) / 3
        year = y
    }

    /// The first day of the quarter. A year alone means January.
    var date: String? {
        guard let year else { return nil }
        return String(format: "%04d-%02d-01", year, ((quarter ?? 1) - 1) * 3 + 1)
    }
}

enum UsageOption: String, CaseIterable, Identifiable {
    case daily, monthly, rare, seasonal

    var id: String { rawValue }

    var label: String {
        switch self {
        case .daily: return "Heavy"
        case .monthly: return "Occasional"
        case .rare: return "Rare"
        case .seasonal: return "Seasonal"
        }
    }

    init(stored: String) {
        switch stored {
        case "daily", "weekly": self = .daily
        case "rare", "never": self = .rare
        case "seasonal": self = .seasonal
        default: self = .monthly
        }
    }
}

/// The item form. Only fields someone changed are sent, so a stored exact
/// date or a usage the form cannot show is never overwritten by opening it.
struct ItemDraft: Equatable {
    var name = ""
    var brand = ""
    var category = "misc"
    var subcategory = ""
    var quality = ""
    var usage = UsageOption.monthly
    var location = ""
    var notes = ""
    var acquired = QuarterYear()
    var replacement = QuarterYear()
    var paid = ""
    var value = ""

    init(category: String = "misc") {
        self.category = category
    }

    init(item: InventoryItem, locale: Locale = .current) {
        name = item.name
        brand = item.brand
        category = item.category
        subcategory = item.subcategory
        quality = item.quality.lowercased()
        usage = UsageOption(stored: item.useFrequency)
        location = item.location
        notes = item.description
        acquired = QuarterYear(date: item.purchaseDate)
        replacement = QuarterYear(date: item.offloadedDate)
        paid = Money.fieldText(item.purchasePrice, locale: locale)
        value = Money.fieldText(item.currentValue, locale: locale)
    }

    var canSave: Bool { !name.trimmed.isEmpty }

    /// The request body: every field for a new item, the changed ones otherwise.
    func body(changedFrom original: ItemDraft?, locale: Locale = .current) throws -> [String: Any] {
        guard canSave else { throw DraftError(message: "Give it a name.") }
        var body: [String: Any] = [:]
        func add(_ key: String, _ field: KeyPath<ItemDraft, String>) {
            if original?[keyPath: field] != self[keyPath: field] { body[key] = self[keyPath: field].trimmed }
        }
        func addDate(_ key: String, _ field: KeyPath<ItemDraft, QuarterYear>) {
            if original?[keyPath: field] != self[keyPath: field] { body[key] = self[keyPath: field].date ?? NSNull() }
        }
        func addMoney(_ key: String, _ field: KeyPath<ItemDraft, String>, _ label: String) throws {
            guard original?[keyPath: field] != self[keyPath: field] else { return }
            body[key] = try money(self[keyPath: field], label, locale)
        }
        add("name", \.name)
        add("brand", \.brand)
        add("category", \.category)
        add("subcategory", \.subcategory)
        add("quality", \.quality)
        add("location", \.location)
        add("description", \.notes)
        if original?.usage != usage { body["useFrequency"] = usage.rawValue }
        addDate("purchaseDate", \.acquired)
        addDate("offloadedDate", \.replacement)
        try addMoney("purchasePrice", \.paid, "Paid")
        try addMoney("currentValue", \.value, "Value")
        return body
    }
}

struct WishlistDraft: Equatable {
    var name = ""
    var price = ""
    var url = ""
    var notes = ""
    var category = "misc"
    var subcategory = ""
    var cooldownDays = Cooldown.defaultDays

    init(name: String = "", url: String = "", category: String = "misc") {
        self.name = name
        self.url = url
        self.category = category
    }

    init(item: WishlistItem, locale: Locale = .current) {
        name = item.name
        price = Money.fieldText(item.price, locale: locale)
        url = item.url
        notes = item.notes
        category = item.category
        subcategory = item.subcategory
        cooldownDays = item.cooldownDays
    }

    var canSave: Bool { !name.trimmed.isEmpty }

    func body(changedFrom original: WishlistDraft?, locale: Locale = .current) throws -> [String: Any] {
        guard canSave else { throw DraftError(message: "Give it a name.") }
        var body: [String: Any] = [:]
        func add(_ key: String, _ field: KeyPath<WishlistDraft, String>) {
            if original?[keyPath: field] != self[keyPath: field] { body[key] = self[keyPath: field].trimmed }
        }
        add("name", \.name)
        add("url", \.url)
        add("notes", \.notes)
        add("category", \.category)
        add("subcategory", \.subcategory)
        if original?.cooldownDays != cooldownDays { body["cooldownDays"] = cooldownDays }
        if original?.price != price { body["price"] = try money(price, "Price", locale) }
        return body
    }
}

private func money(_ text: String, _ label: String, _ locale: Locale) throws -> Any {
    guard let amount = Money.parse(text, locale: locale).amount else {
        throw DraftError(message: "\(label) must be a number, or blank if you do not know it.")
    }
    return amount ?? NSNull()
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

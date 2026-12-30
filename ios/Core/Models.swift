import Foundation

struct User: Codable, Equatable, Identifiable {
    let id: Int
    let email: String
    let name: String
    let currency: String
    let plan: String?
    let hasPassword: Bool

    enum CodingKeys: String, CodingKey {
        case id, email, name, currency, plan, hasPassword
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        email = try c.decodeIfPresent(String.self, forKey: .email) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        currency = try c.decodeIfPresent(String.self, forKey: .currency) ?? "USD"
        plan = try c.decodeIfPresent(String.self, forKey: .plan)
        hasPassword = try c.decodeIfPresent(Bool.self, forKey: .hasPassword) ?? true
    }
}

struct ProfileStats: Codable, Equatable {
    let totalItems: Int
    let ownedCount: Int
    let purgatoryCount: Int
    let offloadedCount: Int
    let wishlistCount: Int
}

struct ProfileResponse: Codable {
    let user: User
    let stats: ProfileStats
}

struct MoneyStats: Codable, Equatable {
    let ownedItems: Int
    let totalValueOwned: Double
    let totalSpent: Double
    let lifetimeSalesEarnings: Double

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ownedItems = try c.decodeIfPresent(Int.self, forKey: .ownedItems) ?? 0
        totalValueOwned = try c.decodeIfPresent(Double.self, forKey: .totalValueOwned) ?? 0
        totalSpent = try c.decodeIfPresent(Double.self, forKey: .totalSpent) ?? 0
        lifetimeSalesEarnings = try c.decodeIfPresent(Double.self, forKey: .lifetimeSalesEarnings) ?? 0
    }
}

struct SessionResponse: Codable {
    let user: User?
}

struct AuthResponse: Codable {
    let user: User
}

struct AuthProvidersResponse: Codable, Equatable {
    let google: Bool
    let apple: Bool
}

enum ProfileRules {
    static func needsPasswordForEmailChange(currentEmail: String, newEmail: String, hasPassword: Bool) -> Bool {
        guard hasPassword else { return false }
        let current = currentEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let next = newEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return !next.isEmpty && next != current
    }
}

enum SignUpRules {
    /// Not while the second password is still being typed and is right so far.
    static func showsMismatch(password: String, confirmation: String) -> Bool {
        !password.hasPrefix(confirmation)
    }
}

struct APIErrorBody: Codable {
    let error: String?
}

struct WishlistItem: Codable, Identifiable, Equatable {
    let id: Int
    let name: String
    let category: String
    let subcategory: String
    let price: Double?
    let url: String
    let notes: String
    let priority: Int
    let cooldownDays: Int
    let photoPath: String?
    let createdAt: String
    let updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, name, category, subcategory, price, url, notes, priority, cooldownDays, photoPath, createdAt, updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category) ?? "misc"
        subcategory = try c.decodeIfPresent(String.self, forKey: .subcategory) ?? ""
        price = try c.decodeIfPresent(Double.self, forKey: .price)
        url = try c.decodeIfPresent(String.self, forKey: .url) ?? ""
        notes = try c.decodeIfPresent(String.self, forKey: .notes) ?? ""
        priority = try c.decodeIfPresent(Int.self, forKey: .priority) ?? 50
        cooldownDays = try c.decodeIfPresent(Int.self, forKey: .cooldownDays) ?? Cooldown.defaultDays
        photoPath = try c.decodeIfPresent(String.self, forKey: .photoPath)
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt) ?? ""
    }
}

struct AvoidedTotals: Codable, Equatable {
    let total: Double
    let count: Int

    init(total: Double, count: Int) {
        self.total = total
        self.count = count
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        total = try c.decodeIfPresent(Double.self, forKey: .total) ?? 0
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
    }
}

struct WishlistResponse: Codable {
    let items: [WishlistItem]
    let avoided: AvoidedTotals
}

struct WishlistItemResponse: Codable {
    let item: WishlistItem
}

struct SkipWishlistResponse: Codable {
    let ok: Bool?
    let avoidedId: Int?
    let deletedItem: WishlistItem?
    let avoided: AvoidedTotals?
}

struct RestoreWishlistResponse: Codable {
    let item: WishlistItem
    let avoided: AvoidedTotals
}

struct InventoryItem: Codable, Identifiable, Equatable, Hashable {
    let id: Int
    let name: String
    let brand: String
    let category: String
    let subcategory: String
    let quality: String
    let description: String
    let location: String
    let purchaseDate: String?
    let purgatoryDate: String?
    /// When it left. On an item still owned, the planned replacement date.
    let offloadedDate: String?
    /// What it sold for. `nil` was never recorded, `0` was free.
    let disposalAmount: Double?
    let purchasePrice: Double?
    let currentValue: Double?
    let status: String
    let lastUsedAt: String?
    let useFrequency: String
    let photoPath: String?
    let createdAt: String
    let updatedAt: String

    var isOwned: Bool { status == "owned" }
    var isPurgatory: Bool { status == "purgatory" }
    var isOffloaded: Bool { ["sold", "donated", "disposed", "closed", "offloaded"].contains(status) }

    /// How it left, in words. `nil` while it is still here.
    var outcomeLabel: String? {
        guard isOffloaded else { return nil }
        return Disposition(rawValue: status)?.label ?? (status == "closed" ? "Closed" : "Offloaded")
    }

    enum CodingKeys: String, CodingKey {
        case id, name, brand, category, subcategory, quality, description, location
        case purchaseDate, purgatoryDate, offloadedDate, disposalAmount, purchasePrice, currentValue, status
        case lastUsedAt, useFrequency, photoPath, createdAt, updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        brand = try c.decodeIfPresent(String.self, forKey: .brand) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category) ?? "misc"
        subcategory = try c.decodeIfPresent(String.self, forKey: .subcategory) ?? ""
        quality = try c.decodeIfPresent(String.self, forKey: .quality) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        location = try c.decodeIfPresent(String.self, forKey: .location) ?? ""
        purchaseDate = try c.decodeIfPresent(String.self, forKey: .purchaseDate)
        purgatoryDate = try c.decodeIfPresent(String.self, forKey: .purgatoryDate)
        offloadedDate = try c.decodeIfPresent(String.self, forKey: .offloadedDate)
        disposalAmount = try c.decodeIfPresent(Double.self, forKey: .disposalAmount)
        purchasePrice = try c.decodeIfPresent(Double.self, forKey: .purchasePrice)
        currentValue = try c.decodeIfPresent(Double.self, forKey: .currentValue)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "owned"
        lastUsedAt = try c.decodeIfPresent(String.self, forKey: .lastUsedAt)
        useFrequency = try c.decodeIfPresent(String.self, forKey: .useFrequency) ?? "unknown"
        photoPath = try c.decodeIfPresent(String.self, forKey: .photoPath)
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt) ?? ""
    }
}

struct ItemsResponse: Codable {
    let items: [InventoryItem]
}

struct ItemResponse: Codable {
    let item: InventoryItem
}

struct ConvertResponse: Codable {
    let item: InventoryItem
}

enum Disposition: String, CaseIterable, Identifiable {
    case sold, donated, disposed, closed

    var id: String { rawValue }

    var label: String {
        switch self {
        case .sold: return "Sold"
        case .donated: return "Donated"
        case .disposed: return "Disposed"
        case .closed: return "Closed"
        }
    }
}

struct CategoryGroup: Codable, Equatable {
    let category: String
    let subcategories: [String]

    /// Used until the account's own list has loaded. Same as the server's defaults.
    static let defaults = ["clothing", "electronics", "home", "kitchen", "misc"]
        .map { CategoryGroup(category: $0, subcategories: []) }
}

struct CategoriesResponse: Codable {
    let categories: [CategoryGroup]
}

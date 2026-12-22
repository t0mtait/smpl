import Foundation

struct User: Codable, Equatable, Identifiable {
    let id: Int
    let email: String
    let name: String
    let currency: String
    let plan: String?
    let emailReminders: Bool
    let hasPassword: Bool

    enum CodingKeys: String, CodingKey {
        case id, email, name, currency, plan, emailReminders, hasPassword
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        email = try c.decodeIfPresent(String.self, forKey: .email) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        currency = try c.decodeIfPresent(String.self, forKey: .currency) ?? "USD"
        plan = try c.decodeIfPresent(String.self, forKey: .plan)
        emailReminders = try c.decodeIfPresent(Bool.self, forKey: .emailReminders) ?? true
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
    let neverUsed: Int
    let idleOver90Days: Int

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ownedItems = try c.decodeIfPresent(Int.self, forKey: .ownedItems) ?? 0
        totalValueOwned = try c.decodeIfPresent(Double.self, forKey: .totalValueOwned) ?? 0
        totalSpent = try c.decodeIfPresent(Double.self, forKey: .totalSpent) ?? 0
        lifetimeSalesEarnings = try c.decodeIfPresent(Double.self, forKey: .lifetimeSalesEarnings) ?? 0
        neverUsed = try c.decodeIfPresent(Int.self, forKey: .neverUsed) ?? 0
        idleOver90Days = try c.decodeIfPresent(Int.self, forKey: .idleOver90Days) ?? 0
    }
}

struct SessionResponse: Codable {
    let user: User?
}

struct AuthResponse: Codable {
    let user: User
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
    let createdAt: String
    let updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, name, category, subcategory, price, url, notes, priority, cooldownDays, createdAt, updatedAt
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
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt) ?? ""
    }
}

struct AvoidedTotals: Codable, Equatable {
    let total: Double
    let count: Int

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
    let avoided: AvoidedTotals?
}

struct InventoryItem: Codable, Identifiable, Equatable, Hashable {
    let id: Int
    let name: String
    let brand: String
    let category: String
    let subcategory: String
    let description: String
    let location: String
    let purchaseDate: String?
    let purgatoryDate: String?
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

    enum CodingKeys: String, CodingKey {
        case id, name, brand, category, subcategory, description, location
        case purchaseDate, purgatoryDate, purchasePrice, currentValue, status
        case lastUsedAt, useFrequency, photoPath, createdAt, updatedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        brand = try c.decodeIfPresent(String.self, forKey: .brand) ?? ""
        category = try c.decodeIfPresent(String.self, forKey: .category) ?? "misc"
        subcategory = try c.decodeIfPresent(String.self, forKey: .subcategory) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        location = try c.decodeIfPresent(String.self, forKey: .location) ?? ""
        purchaseDate = try c.decodeIfPresent(String.self, forKey: .purchaseDate)
        purgatoryDate = try c.decodeIfPresent(String.self, forKey: .purgatoryDate)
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
    case sold, donated, disposed

    var id: String { rawValue }

    var label: String {
        switch self {
        case .sold: return "Sold"
        case .donated: return "Donated"
        case .disposed: return "Disposed"
        }
    }
}

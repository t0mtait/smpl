import XCTest
@testable import SmplCore

/// Runs the app's API client against a real smpl server on this machine.
/// Skipped unless SMPL_TEST_SERVER is set; `ios/scripts/check.sh` sets it.
final class ServerTests: XCTestCase {
    private var api: APIClient!
    // A 1x1 JPEG is enough for the upload checks, which look at the type and size.
    private let jpeg = Data([0xFF, 0xD8, 0xFF, 0xE0]) + Data(repeating: 0, count: 200)

    override func setUp() async throws {
        guard let address = ProcessInfo.processInfo.environment["SMPL_TEST_SERVER"], let url = URL(string: address) else {
            throw XCTSkip("SMPL_TEST_SERVER is not set")
        }
        XCTAssertTrue(["127.0.0.1", "localhost"].contains(url.host ?? ""), "Only test against a local server")
        api = APIClient(baseURL: url)
        api.clearCookies()
        let signedOut = try await api.sessionUser()
        XCTAssertNil(signedOut)
        _ = try await api.register(email: "ios-\(UUID().uuidString.lowercased())@example.com", password: "password-123", name: "Tester")
    }

    func testAWrongPasswordIsExplained() async throws {
        let signedIn = try await api.sessionUser()
        let user = try XCTUnwrap(signedIn)
        try await api.logout()
        do {
            _ = try await api.login(email: user.email, password: "wrong")
            XCTFail("Signed in with a wrong password")
        } catch {
            XCTAssertEqual(error.localizedDescription, "Incorrect email or password")
        }
        do {
            _ = try await api.items()
            XCTFail("Read items while signed out")
        } catch APIClientError.notSignedIn {}
        _ = try await api.login(email: user.email, password: "password-123")
        let items = try await api.items()
        XCTAssertEqual(items, [])
    }

    func testAnItemsWholeLife() async throws {
        var draft = ItemDraft(category: "home")
        draft.name = "Lamp"
        draft.paid = "12,50"
        draft.quality = "high"
        draft.acquired = QuarterYear(quarter: 2, year: 2025)
        var item = try await api.createItem(draft.body(changedFrom: nil))
        XCTAssertEqual(item.purchasePrice, 12.5)
        XCTAssertNil(item.currentValue)
        XCTAssertEqual(item.purchaseDate, "2025-04-01")
        XCTAssertNil(item.photoPath)

        let original = ItemDraft(item: item)
        draft = original
        draft.paid = ""
        draft.value = "0"
        item = try await api.updateItem(id: item.id, draft.body(changedFrom: original))
        XCTAssertNil(item.purchasePrice)
        XCTAssertEqual(item.currentValue, 0)
        XCTAssertEqual(item.quality.lowercased(), "high")

        item = try await api.setLastUsed(id: item.id, date: "2026-12-29")
        XCTAssertEqual(item.lastUsedAt, "2026-12-29")
        item = try await api.setLastUsed(id: item.id, date: nil)
        XCTAssertNil(item.lastUsedAt)

        item = try await api.uploadPhoto(itemID: item.id, PhotoUpload(jpeg: jpeg, thumb: jpeg.prefix(100)))
        let photo = try XCTUnwrap(item.photoPath)
        let full = try await api.photoData(path: photo, small: false)
        let small = try await api.photoData(path: photo, small: true)
        XCTAssertEqual(full, jpeg)
        XCTAssertEqual(small, jpeg.prefix(100))

        item = try await api.moveToPurgatory(id: item.id)
        XCTAssertTrue(item.isPurgatory)
        item = try await api.keepFromPurgatory(id: item.id)
        XCTAssertTrue(item.isOwned)
        _ = try await api.offload(id: item.id, disposition: .sold, amount: nil, date: "2026-12-29", notes: "")
        let listed = try await api.items()
        let sold = try XCTUnwrap(listed.first)
        XCTAssertEqual(sold.outcomeLabel, "Sold")
        XCTAssertEqual(sold.offloadedDate, "2026-12-29")
        XCTAssertNil(sold.disposalAmount)
        _ = try await api.stats()
        let profile = try await api.profile()
        XCTAssertEqual(profile.stats.offloadedCount, 1)
    }

    func testAWishesWholeLife() async throws {
        var draft = WishlistDraft(name: "Boots", url: "https://shop.example/boots", category: "clothing")
        draft.price = "80"
        var wish = try await api.addWishlistItem(draft.body(changedFrom: nil))
        XCTAssertEqual(wish.category, "clothing")
        XCTAssertEqual(wish.cooldownDays, 30)
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: wish.createdAt), 0)

        let original = WishlistDraft(item: wish)
        draft = original
        draft.price = ""
        draft.cooldownDays = 7
        draft.subcategory = "Shoes"
        wish = try await api.updateWishlistItem(id: wish.id, draft.body(changedFrom: original))
        XCTAssertNil(wish.price)
        XCTAssertEqual(wish.cooldownDays, 7)
        XCTAssertEqual(wish.url, "https://shop.example/boots")
        let groups = try await api.categories()
        XCTAssertEqual(groups.first { $0.category == "clothing" }?.subcategories, ["Shoes"])

        let bought = try await api.convertWishlistItem(id: wish.id, purchasePrice: wish.price)
        XCTAssertNil(bought.purchasePrice)
        let skipped = try await api.addWishlistItem(["name": "Hat", "price": 15])
        let totals = try await api.skipWishlistItem(id: skipped.id)
        XCTAssertEqual(totals, AvoidedTotals(total: 15, count: 1))
        let left = try await api.wishlist()
        XCTAssertTrue(left.items.isEmpty)
    }
}

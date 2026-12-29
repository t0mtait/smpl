import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
#if canImport(SmplCore)
@testable import SmplCore
#endif

/// Runs the app's API client against a real smpl server on this machine.
/// Skipped unless SMPL_TEST_SERVER is set; `ios/scripts/check.sh` sets it.
final class ServerTests: XCTestCase {
    private var api: APIClient!
    private var serverURL: URL!
    private var tokenStore: InMemorySessionStore!
    // A 1x1 JPEG is enough for the upload checks, which look at the type and size.
    private let jpeg = Data([0xFF, 0xD8, 0xFF, 0xE0]) + Data(repeating: 0, count: 200)

    override func setUp() async throws {
        guard let address = ProcessInfo.processInfo.environment["SMPL_TEST_SERVER"], let url = URL(string: address) else {
            throw XCTSkip("SMPL_TEST_SERVER is not set")
        }
        XCTAssertTrue(["127.0.0.1", "localhost"].contains(url.host ?? ""), "Only test against a local server")
        serverURL = url
        tokenStore = InMemorySessionStore()
        api = APIClient(baseURL: url, tokenStore: tokenStore)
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

    func testAnItemsWholeLifeAndRestore() async throws {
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
        _ = try await api.offload(id: item.id, disposition: .closed, amount: nil, date: "2026-12-29", notes: "retired")
        let listed = try await api.items()
        let closed = try XCTUnwrap(listed.first)
        XCTAssertEqual(closed.outcomeLabel, "Closed")
        XCTAssertEqual(closed.offloadedDate, "2026-12-29")
        XCTAssertNil(closed.disposalAmount)

        let restored = try await api.restoreItem(id: closed.id)
        XCTAssertTrue(restored.isOwned)
        XCTAssertNil(restored.outcomeLabel)

        _ = try await api.stats()
        let profile = try await api.profile()
        XCTAssertEqual(profile.stats.offloadedCount, 0)
    }

    func testAWishesWholeLifePhotoDeleteAndRestore() async throws {
        var draft = WishlistDraft(name: "Boots", url: "https://shop.example/boots", category: "clothing")
        draft.price = "80"
        var wish = try await api.addWishlistItem(draft.body(changedFrom: nil))
        XCTAssertEqual(wish.category, "clothing")
        XCTAssertEqual(wish.cooldownDays, 30)
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: wish.createdAt), 0)

        wish = try await api.uploadWishlistPhoto(wishID: wish.id, PhotoUpload(jpeg: jpeg, thumb: jpeg.prefix(100)))
        let wishPhoto = try XCTUnwrap(wish.photoPath)
        let fullWishPhoto = try await api.photoData(path: wishPhoto, small: false)
        let smallWishPhoto = try await api.photoData(path: wishPhoto, small: true)
        XCTAssertEqual(fullWishPhoto, jpeg)
        XCTAssertEqual(smallWishPhoto, jpeg.prefix(100))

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

        // Delete without counting
        let typo = try await api.addWishlistItem(["name": "Typo", "price": 50])
        let delResp = try await api.removeWishlistItem(id: typo.id, avoided: false)
        XCTAssertNil(delResp.avoidedId)
        XCTAssertEqual(delResp.avoided, AvoidedTotals(total: 0, count: 0))

        // Skip + undo via restore
        let skipped = try await api.addWishlistItem(["name": "Hat", "price": 15])
        let skipResp = try await api.removeWishlistItem(id: skipped.id, avoided: true)
        XCTAssertEqual(skipResp.avoided, AvoidedTotals(total: 15, count: 1))
        let deletedItem = try XCTUnwrap(skipResp.deletedItem)
        let restored = try await api.restoreWishlistItem(deletedItem, avoidedId: skipResp.avoidedId)
        XCTAssertEqual(restored.avoided, AvoidedTotals(total: 0, count: 0))
        XCTAssertEqual(restored.item.name, "Hat")
        XCTAssertEqual(restored.item.createdAt, deletedItem.createdAt)
    }

    func testEmailChangePasswordCheckTokenStoreAndAccountDeletion() async throws {
        // Providers endpoint works.
        let providers = try await api.authProviders()
        _ = (providers.google, providers.apple)

        // TokenStore persisted smpl_session and restores session when HTTPCookieStorage is cleared.
        XCTAssertNotNil(tokenStore.load(server: serverURL))
        for cookie in HTTPCookieStorage.shared.cookies ?? [] where cookie.name == "smpl_session" {
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
        let restoredClient = APIClient(baseURL: serverURL, cookies: .shared, tokenStore: tokenStore)
        let user = try await restoredClient.sessionUser()
        XCTAssertNotNil(user)

        // Changing email requires currentPassword.
        let newEmail = "moved-\(UUID().uuidString.lowercased())@example.com"
        do {
            _ = try await restoredClient.updateProfile(email: newEmail)
            XCTFail("Changed email without current password")
        } catch {
            XCTAssertTrue(error.localizedDescription.contains("current password"))
        }
        let updated = try await restoredClient.updateProfile(email: newEmail, currentPassword: "password-123")
        XCTAssertEqual(updated.email, newEmail)

        // Delete account validation + deletion.
        do {
            try await restoredClient.deleteAccount(confirmation: "nope", password: "password-123")
            XCTFail("Accepted wrong delete confirmation")
        } catch {}

        do {
            try await restoredClient.deleteAccount(confirmation: "delete my account", password: "wrong-password")
            XCTFail("Accepted wrong delete password")
        } catch {
            XCTAssertEqual(error.localizedDescription, "Current password is incorrect")
        }

        try await restoredClient.deleteAccount(confirmation: "delete my account", password: "password-123")
        XCTAssertNil(tokenStore.load(server: serverURL))
        let afterDelete = try await restoredClient.sessionUser()
        XCTAssertNil(afterDelete)

        // Deleting an account with omitted password also succeeds.
        _ = try await api.register(email: "ios-omit-\(UUID().uuidString.lowercased())@example.com", password: "password-123", name: "Omit")
        try await api.deleteAccount(confirmation: "delete my account", password: nil)
        let afterOmitDelete = try await api.sessionUser()
        XCTAssertNil(afterOmitDelete)
    }
}

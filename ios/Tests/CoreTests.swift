import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(Security)
import Security
#endif
import XCTest
#if canImport(SmplCore)
@testable import SmplCore
#endif

private let us = Locale(identifier: "en_US")
private let germany = Locale(identifier: "de_DE")

private func calendar(_ zone: String) -> Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: zone)!
    return calendar
}

private func instant(_ iso: String) -> Date {
    ISO8601DateFormatter().date(from: iso)!
}

private func item(_ fields: [String: Any]) -> InventoryItem {
    let all = ["id": 1, "name": "Lamp"].merging(fields) { $1 }
    return try! JSONDecoder().decode(InventoryItem.self, from: JSONSerialization.data(withJSONObject: all))
}

private func wish(_ fields: [String: Any]) -> WishlistItem {
    let all = ["id": 1, "name": "Boots", "createdAt": "2026-12-01 12:00:00"].merging(fields) { $1 }
    return try! JSONDecoder().decode(WishlistItem.self, from: JSONSerialization.data(withJSONObject: all))
}

final class MoneyTests: XCTestCase {
    func testDecimalCommaAndPointAreTheSameEverywhere() {
        for locale in [us, germany] {
            XCTAssertEqual(Money.parse("12,50", locale: locale), .value(12.5))
            XCTAssertEqual(Money.parse("12.50", locale: locale), .value(12.5))
            XCTAssertEqual(Money.parse("1.299,00", locale: locale), .value(1299))
            XCTAssertEqual(Money.parse("1,299.00", locale: locale), .value(1299))
            XCTAssertEqual(Money.parse("1 299,5", locale: locale), .value(1299.5))
            XCTAssertEqual(Money.parse("1,234,567", locale: locale), .value(1_234_567))
        }
    }

    func testThreeDigitsAfterOneSeparatorFollowTheRegion() {
        XCTAssertEqual(Money.parse("1,299", locale: us), .value(1299))
        XCTAssertEqual(Money.parse("1.299", locale: germany), .value(1299))
        XCTAssertEqual(Money.parse("0,125", locale: us), .value(0.125))
    }

    func testBlankIsUnknownAndZeroIsFree() {
        XCTAssertEqual(Money.parse("  ", locale: us), .blank)
        XCTAssertEqual(Money.parse("0", locale: us), .value(0))
        XCTAssertEqual(Money.parse("0,00", locale: germany), .value(0))
    }

    func testRejectsWhatIsNotAPrice() {
        for text in ["-5", "abc", "12..5", ".", "1,2,3", "1.2.3,4", "$5", "1e5"] {
            XCTAssertEqual(Money.parse(text, locale: us), .invalid, text)
        }
    }

    func testFieldTextReadsBack() {
        for locale in [us, germany] {
            for value in [0, 5, 12.5, 1299, 1299.99, 1_000_000] {
                XCTAssertEqual(Money.parse(Money.fieldText(value, locale: locale), locale: locale), .value(value))
            }
        }
        XCTAssertEqual(Money.fieldText(nil), "")
        XCTAssertEqual(Money.fieldText(12.5, locale: germany), "12,50")
    }
}

final class DateTests: XCTestCase {
    func testAnEveningInNewYorkIsNotTomorrow() {
        let newYork = calendar("America/New_York")
        // 9 pm on Dec 10 in New York is already Dec 11 in UTC.
        XCTAssertEqual(Formatters.localDate(fromInstant: "2026-12-11 02:00:00", calendar: newYork), "2026-12-10")
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: "2026-12-11 02:00:00", now: instant("2026-12-11T03:00:00Z"), calendar: newYork), 0)
        // The next morning there is one day later, though UTC has the same date.
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: "2026-12-11 02:00:00", now: instant("2026-12-11T14:00:00Z"), calendar: newYork), 1)
    }

    func testAMorningInTokyoIsNotYesterday() {
        XCTAssertEqual(Formatters.localDate(fromInstant: "2026-12-10T23:30:00.000Z", calendar: calendar("Asia/Tokyo")), "2026-12-11")
    }

    func testAPlainDateIsKept() {
        for zone in ["America/Los_Angeles", "Asia/Tokyo"] {
            XCTAssertEqual(Formatters.localDate(fromInstant: "2026-12-10", calendar: calendar(zone)), "2026-12-10")
        }
    }

    func testDaysAcrossAClockChange() {
        XCTAssertEqual(Formatters.daysSince("2026-03-07", now: instant("2026-03-09T12:00:00Z"), calendar: calendar("America/New_York")), 2)
    }

    func testDatesAreAlwaysGregorian() {
        XCTAssertEqual(Formatters.localCalendar.identifier, .gregorian)
    }

    func testQuarters() {
        XCTAssertEqual(QuarterYear(date: "2025-11-03"), QuarterYear(quarter: 4, year: 2025))
        XCTAssertEqual(QuarterYear(quarter: 4, year: 2025).date, "2025-10-01")
        XCTAssertEqual(QuarterYear(quarter: nil, year: 2025).date, "2025-01-01")
        XCTAssertNil(QuarterYear(quarter: 2, year: nil).date)
        XCTAssertEqual(QuarterYear(date: nil), QuarterYear())
    }
}

final class DraftTests: XCTestCase {
    func testOpeningAndSavingAnItemChangesNothing() throws {
        let stored = item(["purchaseDate": "2025-11-03", "purchasePrice": 12.345, "useFrequency": "never", "quality": "High"])
        let draft = ItemDraft(item: stored, locale: us)
        XCTAssertTrue(try draft.body(changedFrom: draft, locale: us).isEmpty)
    }

    func testOnlyChangedFieldsAreSent() throws {
        let original = ItemDraft(item: item(["purchasePrice": 20, "brand": "Ikea"]), locale: us)
        var draft = original
        draft.paid = ""
        draft.value = "0"
        draft.name = " Desk lamp "
        let body = try draft.body(changedFrom: original, locale: us)
        XCTAssertEqual(Set(body.keys), ["name", "purchasePrice", "currentValue"])
        XCTAssertEqual(body["name"] as? String, "Desk lamp")
        XCTAssertTrue(body["purchasePrice"] is NSNull)
        XCTAssertEqual(body["currentValue"] as? Double, 0)
    }

    func testANewItemSendsUnknownPricesAsNull() throws {
        var draft = ItemDraft(category: "home")
        draft.name = "Lamp"
        let body = try draft.body(changedFrom: nil, locale: us)
        XCTAssertTrue(body["purchasePrice"] is NSNull)
        XCTAssertTrue(body["purchaseDate"] is NSNull)
        XCTAssertEqual(body["category"] as? String, "home")
    }

    func testBadPricesAndMissingNamesAreExplained() {
        var draft = WishlistDraft(name: "Boots")
        draft.price = "lots"
        XCTAssertThrowsError(try draft.body(changedFrom: nil, locale: us)) {
            XCTAssertEqual($0.localizedDescription, "Price must be a number, or blank if you do not know it.")
        }
        XCTAssertThrowsError(try WishlistDraft().body(changedFrom: nil, locale: us))
    }
}

final class ReminderTests: XCTestCase {
    private let newYork = calendar("America/New_York")

    func testRemindsOnTheMorningAWaitEnds() {
        let plan = Reminder.plan(
            wishlist: [wish(["id": 7, "createdAt": "2026-12-02 02:00:00", "cooldownDays": 10])],
            items: [
                item(["id": 8, "status": "purgatory", "purgatoryDate": "2026-12-01"]),
                item(["id": 9, "status": "owned", "purgatoryDate": "2026-12-01"]),
            ],
            now: instant("2026-12-05T12:00:00Z"), calendar: newYork
        )
        XCTAssertEqual(plan.map(\.id), ["smpl.cooldown.7", "smpl.purgatory.8"])
        // Added on Dec 1 in New York, so ten days end on Dec 11 at 9 am there.
        XCTAssertEqual(plan[0].date, instant("2026-12-11T14:00:00Z"))
        XCTAssertEqual(plan[1].date, instant("2026-12-31T14:00:00Z"))
    }

    func testPastRemindersAreDroppedAndTheRestLimited() {
        let many = (1...100).map { wish(["id": $0, "cooldownDays": $0]) }
        let plan = Reminder.plan(wishlist: many, items: [], now: instant("2026-12-11T15:00:00Z"), calendar: newYork)
        XCTAssertEqual(plan.count, Reminder.limit)
        XCTAssertEqual(plan.first?.itemID, 11)
    }
}

final class SharingTests: XCTestCase {
    func testFindsTheLinkAndNameInSharedText() {
        let link = SharedLink(url: nil, text: "Wool boots - https://shop.example/p/1?a=b\nSent from Shop")
        XCTAssertEqual(link.url, "https://shop.example/p/1?a=b")
        XCTAssertEqual(link.title, "Wool boots")
        XCTAssertEqual(SharedLink(url: "https://a.example/", text: nil).title, "")
    }

    func testASelectionIsNamedByItsOneItemOrItsCount() {
        XCTAssertEqual(["Lamp"].summary, "Lamp")
        XCTAssertEqual(["Lamp", "Sofa"].summary, "2 items")
    }

    func testTheIntroductionExplainsTheThreeLists() {
        XCTAssertEqual(Introduction.pages.map(\.title), ["Inventory", "Purgatory", "Wishlist"])
    }

    func testAKeptLinkIsTakenOnce() {
        let defaults = UserDefaults(suiteName: "smpl.tests.\(UUID().uuidString)")!
        let link = SharedLink(url: "https://a.example/", text: "Boots")
        link.keep(in: defaults)
        XCTAssertEqual(SharedLink.takeKept(from: defaults), link)
        XCTAssertNil(SharedLink.takeKept(from: defaults))
    }

    func testTheWidgetShowsTheWaitThatEndsFirst() {
        let snapshot = WidgetSnapshot(
            wishlist: [wish(["name": "Later", "cooldownDays": 30]), wish(["name": "Sooner", "cooldownDays": 5])]
        )
        let utc = calendar("UTC")
        XCTAssertEqual(snapshot.next(on: instant("2026-12-03T12:00:00Z"), calendar: utc)?.name, "Sooner")
        XCTAssertEqual(snapshot.next(on: instant("2026-12-03T12:00:00Z"), calendar: utc)?.days, 3)
        XCTAssertEqual(snapshot.next(on: instant("2026-12-20T12:00:00Z"), calendar: utc)?.days, 0)
        let defaults = UserDefaults(suiteName: "smpl.tests.\(UUID().uuidString)")!
        snapshot.save(to: defaults)
        XCTAssertEqual(WidgetSnapshot.load(from: defaults), snapshot)
        WidgetSnapshot.clear(in: defaults)
        XCTAssertNil(WidgetSnapshot.load(from: defaults))
    }

    func testListsUseTheSmallCopyOnlyWhenThereIsOne() {
        XCTAssertEqual(PhotoPath.list("u1-item-2-170-t.jpg"), "/api/photos/u1-item-2-170-t.jpg/thumb")
        XCTAssertEqual(PhotoPath.list("u1-item-w2-170-t.webp"), "/api/photos/u1-item-w2-170-t.webp/thumb")
        XCTAssertEqual(PhotoPath.list("u1-item-2-170-tw.webp"), "/api/photos/u1-item-2-170-tw.webp/thumb")
        XCTAssertEqual(PhotoPath.list("u1-item-w2-170-tw.webp"), "/api/photos/u1-item-w2-170-tw.webp/thumb")
        XCTAssertEqual(PhotoPath.list("u1-item-2-170.jpg"), "/api/photos/u1-item-2-170.jpg")
    }
}

final class PhotoCacheStoreTests: XCTestCase {
    private var dir: URL!

    override func setUp() {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent("smpl-photo-cache-\(UUID().uuidString)", isDirectory: true)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: dir)
    }

    func testReadsWritesSeparatesVariantsAndClears() {
        let store = PhotoCacheStore(directory: dir)
        let smallData = Data("small-bytes".utf8)
        let fullData = Data("full-bytes".utf8)
        store.write(smallData, path: "u1-item-2-10-t.jpg", small: true)
        store.write(fullData, path: "u1-item-2-10-t.jpg", small: false)
        XCTAssertEqual(store.read(path: "u1-item-2-10-t.jpg", small: true), smallData)
        XCTAssertEqual(store.read(path: "u1-item-2-10-t.jpg", small: false), fullData)
        store.clear()
        XCTAssertNil(store.read(path: "u1-item-2-10-t.jpg", small: true))
        XCTAssertNil(store.read(path: "u1-item-2-10-t.jpg", small: false))
    }

    func testRejectsUnsafePaths() {
        for bad in ["", "  ", ".", "..", "../secret.jpg", "dir/file.jpg", "dir\\file.jpg"] {
            XCTAssertNil(PhotoCacheStore.cacheFilename(path: bad, small: true), bad)
        }
        XCTAssertEqual(PhotoCacheStore.cacheFilename(path: "u1-item-2.jpg", small: true), "list-u1-item-2.jpg")
        XCTAssertEqual(PhotoCacheStore.cacheFilename(path: "u1-item-2.jpg", small: false), "full-u1-item-2.jpg")
    }

    func testPrunesOldestFilesOverMaxBytes() throws {
        let store = PhotoCacheStore(directory: dir, maxBytes: 250)
        let chunk = Data(repeating: 0x41, count: 100)
        store.write(chunk, path: "a.jpg", small: true)
        if let aURL = store.fileURL(path: "a.jpg", small: true) {
            try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSince1970: 1000)], ofItemAtPath: aURL.path)
        }
        store.write(chunk, path: "b.jpg", small: true)
        if let bURL = store.fileURL(path: "b.jpg", small: true) {
            try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSince1970: 2000)], ofItemAtPath: bURL.path)
        }
        store.write(chunk, path: "c.jpg", small: true)
        XCTAssertNil(store.read(path: "a.jpg", small: true))
        XCTAssertEqual(store.read(path: "b.jpg", small: true), chunk)
        XCTAssertEqual(store.read(path: "c.jpg", small: true), chunk)
    }
}

final class ThemeTokensTests: XCTestCase {
    private func assertRGB(_ actual: ThemeTokens.RGB, _ expected: (Int, Int, Int), _ label: String = "") {
        XCTAssertEqual(actual.r, expected.0, label)
        XCTAssertEqual(actual.g, expected.1, label)
        XCTAssertEqual(actual.b, expected.2, label)
    }

    private func contrast(_ a: ThemeTokens.RGB, _ b: ThemeTokens.RGB) -> Double {
        func luminance(_ c: ThemeTokens.RGB) -> Double {
            func linear(_ v: Int) -> Double {
                let s = Double(v) / 255
                return s <= 0.03928 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b)
        }
        let (x, y) = (luminance(a), luminance(b))
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    func testButtonsAndTextStandOutInBothModes() {
        typealias T = ThemeTokens
        for (name, mode) in [("light", \T.ColorPair.light), ("dark", \T.ColorPair.dark)] {
            for color in [T.brand, T.accent, T.clay, T.danger] {
                XCTAssertGreaterThanOrEqual(contrast(T.brandFg[keyPath: mode], color[keyPath: mode]), 4.5, "\(name) button text")
                for surface in [T.paper, T.card] {
                    XCTAssertGreaterThanOrEqual(contrast(color[keyPath: mode], surface[keyPath: mode]), 4.5, "\(name) button on its background")
                }
            }
            for surface in [T.paper, T.card, T.wash, T.accentSoft] {
                XCTAssertGreaterThanOrEqual(contrast(T.muted[keyPath: mode], surface[keyPath: mode]), 4.5, "\(name) muted text")
            }
            for surface in [T.paper, T.card] {
                XCTAssertGreaterThanOrEqual(contrast(T.lineStrong[keyPath: mode], surface[keyPath: mode]), 3, "\(name) button edge")
            }
            XCTAssertGreaterThanOrEqual(contrast(T.clayMark[keyPath: mode], T.card[keyPath: mode]), 3, "\(name) tab icon")
        }
    }

    func testLightPaletteMatchesGlobalsCss() {
        assertRGB(ThemeTokens.paper.light, (241, 238, 230))
        assertRGB(ThemeTokens.card.light, (255, 255, 255))
        assertRGB(ThemeTokens.wash.light, (232, 228, 219))
        assertRGB(ThemeTokens.line.light, (206, 200, 189))
        assertRGB(ThemeTokens.lineSoft.light, (222, 217, 207))
        assertRGB(ThemeTokens.lineStrong.light, (138, 132, 119))
        assertRGB(ThemeTokens.ink.light, (22, 21, 18))
        assertRGB(ThemeTokens.inkSoft.light, (52, 51, 45))
        assertRGB(ThemeTokens.muted.light, (82, 79, 71))
        assertRGB(ThemeTokens.brand.light, (22, 21, 18))
        assertRGB(ThemeTokens.brandFg.light, (247, 245, 240))
        assertRGB(ThemeTokens.accent.light, (53, 84, 47))
        assertRGB(ThemeTokens.accentSoft.light, (226, 237, 221))
        assertRGB(ThemeTokens.clay.light, (130, 66, 40))
        assertRGB(ThemeTokens.claySoft.light, (248, 233, 225))
        assertRGB(ThemeTokens.clayMark.light, (174, 98, 63))
        assertRGB(ThemeTokens.danger.light, (160, 20, 20))
        assertRGB(ThemeTokens.dangerSoft.light, (252, 236, 234))

        let expected: [((Int, Int, Int), (Int, Int, Int))] = [
            ((53, 84, 47), (226, 237, 221)),
            ((130, 66, 40), (248, 233, 225)),
            ((48, 73, 102), (228, 236, 244)),
            ((102, 78, 8), (249, 239, 210)),
            ((94, 62, 100), (238, 231, 241)),
            ((29, 86, 82), (224, 239, 238)),
            ((118, 56, 65), (245, 229, 231)),
            ((82, 79, 71), (232, 228, 219)),
        ]
        for (idx, pair) in expected.enumerated() {
            let chip = ThemeTokens.chip(idx + 1)
            assertRGB(chip.fg.light, pair.0, "light chip \(idx + 1) fg")
            assertRGB(chip.bg.light, pair.1, "light chip \(idx + 1) bg")
        }
    }

    func testDarkPaletteMatchesGlobalsCss() {
        assertRGB(ThemeTokens.paper.dark, (16, 15, 14))
        assertRGB(ThemeTokens.card.dark, (25, 24, 22))
        assertRGB(ThemeTokens.wash.dark, (34, 33, 30))
        assertRGB(ThemeTokens.line.dark, (51, 50, 45))
        assertRGB(ThemeTokens.lineSoft.dark, (36, 35, 32))
        assertRGB(ThemeTokens.lineStrong.dark, (112, 109, 100))
    }

    func testDarkChipsMatchGlobalsCss() {
        let expected: [((Int, Int, Int), (Int, Int, Int))] = [
            ((169, 199, 159), (33, 43, 30)),
            ((224, 161, 132), (44, 33, 28)),
            ((151, 185, 219), (28, 36, 46)),
            ((217, 188, 114), (44, 37, 19)),
            ((194, 160, 199), (39, 32, 43)),
            ((128, 197, 191), (26, 42, 41)),
            ((220, 152, 158), (46, 30, 33)),
            ((156, 153, 142), (34, 33, 30)),
        ]
        for (idx, pair) in expected.enumerated() {
            let chip = ThemeTokens.chip(idx + 1)
            assertRGB(chip.fg.dark, pair.0, "chip \(idx + 1) fg")
            assertRGB(chip.bg.dark, pair.1, "chip \(idx + 1) bg")
        }
    }
}

final class AppConfigTests: XCTestCase {
    func testServerAddressesAndRejections() {
        XCTAssertEqual(AppConfig.serverURL("smpl.example")?.absoluteString, "https://smpl.example")
        XCTAssertEqual(AppConfig.serverURL(" http://localhost:3000 ")?.absoluteString, "http://localhost:3000")
        XCTAssertEqual(AppConfig.serverURL("HTTPS://gosmpl.app")?.absoluteString, "https://gosmpl.app")
        XCTAssertEqual(AppConfig.serverURL("Http://127.0.0.1:5099")?.absoluteString, "http://127.0.0.1:5099")
        for invalid in [
            "", "   ", "ftp://smpl.example", "mailto:user@example.com",
            "javascript:alert(1)", "http://", "https://", "not a url",
            "https://example.com:abc", "https://.", "/relative/path",
        ] {
            XCTAssertNil(AppConfig.serverURL(invalid), invalid)
        }
    }

    func testLegalURLs() {
        XCTAssertEqual(AppConfig.legalURL(path: "/privacy", base: "https://gosmpl.app")?.absoluteString, "https://gosmpl.app/privacy")
        XCTAssertEqual(AppConfig.legalURL(path: "terms", base: "http://localhost:3000")?.absoluteString, "http://localhost:3000/terms")
        XCTAssertNil(AppConfig.legalURL(path: "/privacy", base: "ftp://bad.example"))
    }
}

final class ProfileRulesTests: XCTestCase {
    func testNeedsPasswordForEmailChange() {
        XCTAssertFalse(ProfileRules.needsPasswordForEmailChange(currentEmail: "a@b.com", newEmail: "A@B.COM ", hasPassword: true))
        XCTAssertTrue(ProfileRules.needsPasswordForEmailChange(currentEmail: "a@b.com", newEmail: "c@b.com", hasPassword: true))
        XCTAssertFalse(ProfileRules.needsPasswordForEmailChange(currentEmail: "a@b.com", newEmail: "c@b.com", hasPassword: false))
        XCTAssertFalse(ProfileRules.needsPasswordForEmailChange(currentEmail: "a@b.com", newEmail: "   ", hasPassword: true))
    }
}

final class SignUpRulesTests: XCTestCase {
    func testMismatchOnlyShowsOnceItIsCertain() {
        XCTAssertFalse(SignUpRules.showsMismatch(password: "password-1", confirmation: ""))
        XCTAssertFalse(SignUpRules.showsMismatch(password: "password-1", confirmation: "pass"))
        XCTAssertFalse(SignUpRules.showsMismatch(password: "password-1", confirmation: "password-1"))
        XCTAssertTrue(SignUpRules.showsMismatch(password: "password-1", confirmation: "password-2"))
        XCTAssertTrue(SignUpRules.showsMismatch(password: "password-1", confirmation: "password-12"))
    }

    func testQualityIsDescribedLikeTheFilter() {
        XCTAssertEqual(InventoryQualityFilter.describe("high"), "High")
        XCTAssertEqual(InventoryQualityFilter.describe("Budget"), "Low")
        XCTAssertEqual(InventoryQualityFilter.describe("Vintage"), "Vintage")
        XCTAssertEqual(InventoryQualityFilter.describe(" "), "—")
    }
}

final class DispositionTests: XCTestCase {
    func testClosedDispositionSupported() {
        XCTAssertEqual(Disposition.allCases, [.sold, .donated, .disposed, .closed])
        XCTAssertEqual(Disposition.closed.label, "Closed")
        let closedItem = item(["status": "closed"])
        XCTAssertTrue(closedItem.isOffloaded)
        XCTAssertEqual(closedItem.outcomeLabel, "Closed")
    }
}

final class FormatterTests: XCTestCase {
    func testMoneyRulesAndSymbols() {
        XCTAssertEqual(Formatters.money(nil, currency: "USD"), "—")
        XCTAssertEqual(Formatters.money(0, currency: "USD"), "$0")
        XCTAssertEqual(Formatters.money(12.5, currency: "USD"), "$12.50")
        XCTAssertEqual(Formatters.money(-40, currency: "GBP"), "-£40")

        let expected: [(String, String)] = [
            ("USD", "$"), ("CAD", "$"), ("AUD", "$"),
            ("EUR", "€"), ("GBP", "£"), ("JPY", "¥"),
            ("INR", "₹"), ("CHF", "CHF"), ("SEK", "kr"), ("BRL", "R$"),
        ]
        for (code, symbol) in expected {
            XCTAssertEqual(Formatters.currencySymbol(code), symbol, code)
        }
    }

    func testTodayLocalAndDateOnly() {
        let ny = calendar("America/New_York")
        XCTAssertEqual(Formatters.todayLocal(now: instant("2026-12-11T03:00:00Z"), calendar: ny), "2026-12-10")
        XCTAssertEqual(Formatters.dateOnly(instant("2026-12-11T03:00:00Z"), calendar: calendar("UTC")), "2026-12-11")
    }
}

final class CooldownTests: XCTestCase {
    func testCooldownMath() {
        let utc = calendar("UTC")
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: "2026-12-01 00:00:00", now: instant("2026-12-01T12:00:00Z"), calendar: utc), 0)
        XCTAssertEqual(Cooldown.daysWaiting(createdAt: "2026-12-01 00:00:00", now: instant("2026-12-11T12:00:00Z"), calendar: utc), 10)
        XCTAssertEqual(Cooldown.remaining(createdAt: "2026-12-01 00:00:00", cooldownDays: 30, now: instant("2026-12-11T12:00:00Z"), calendar: utc), 20)
        XCTAssertEqual(Cooldown.remaining(createdAt: "2026-12-01 00:00:00", cooldownDays: 10, now: instant("2026-12-15T12:00:00Z"), calendar: utc), 0)
        XCTAssertTrue(Cooldown.isReady(createdAt: "2020-01-01 00:00:00", cooldownDays: 30))
        XCTAssertEqual(Cooldown.progress(createdAt: "2020-01-01 00:00:00", cooldownDays: 30), 1)
    }
}

final class InventorySortingTests: XCTestCase {
    private let sample: [InventoryItem] = [
        item(["id": 1, "name": "Alpha", "category": "kitchen", "currentValue": 50, "purchaseDate": "2024-01-01", "createdAt": "2026-01-02", "useFrequency": "daily"]),
        item(["id": 2, "name": "Beta", "category": "electronics", "currentValue": 200, "purchaseDate": "2025-06-01", "createdAt": "2026-01-01", "useFrequency": "rare"]),
        item(["id": 3, "name": "Gamma", "category": "clothing", "createdAt": "2026-01-03", "useFrequency": "monthly"]),
        item(["id": 4, "name": "Beta", "category": "electronics", "currentValue": 200, "purchaseDate": "2025-06-01", "createdAt": "2026-01-01", "useFrequency": "never"]),
    ]

    func testUnknownsSortLastInBothDirections() {
        let valAsc = InventoryFilter.apply(items: sample, sortKey: .value, ascending: true).map(\.id)
        XCTAssertEqual(valAsc, [1, 2, 4, 3])
        let valDesc = InventoryFilter.apply(items: sample, sortKey: .value, ascending: false).map(\.id)
        XCTAssertEqual(valDesc, [2, 4, 1, 3])

        let acqAsc = InventoryFilter.apply(items: sample, sortKey: .acquired, ascending: true).map(\.id)
        XCTAssertEqual(acqAsc, [1, 2, 4, 3])
        let acqDesc = InventoryFilter.apply(items: sample, sortKey: .acquired, ascending: false).map(\.id)
        XCTAssertEqual(acqDesc, [2, 4, 1, 3])
    }

    func testNameCategoryAddedAndUsageFilters() {
        XCTAssertEqual(InventoryFilter.apply(items: sample, sortKey: .name, ascending: true).map(\.id), [1, 2, 4, 3])
        XCTAssertEqual(InventoryFilter.apply(items: sample, sortKey: .name, ascending: false).map(\.id), [3, 2, 4, 1])
        XCTAssertEqual(InventoryFilter.apply(items: sample, sortKey: .category, ascending: true).map(\.id), [3, 2, 4, 1])
        XCTAssertEqual(InventoryFilter.apply(items: sample, sortKey: .added, ascending: false).map(\.id), [3, 1, 2, 4])
        XCTAssertEqual(InventoryFilter.apply(items: sample, usage: .heavy).map(\.id), [1])
        XCTAssertEqual(InventoryFilter.apply(items: sample, usage: .occasional).map(\.id), [3])
        XCTAssertEqual(InventoryFilter.apply(items: sample, usage: .rare, sortKey: .name, ascending: true).map(\.id), [2, 4])
    }

    func testQualityFilter() {
        let rated: [InventoryItem] = [
            item(["id": 1, "name": "A", "quality": "high", "useFrequency": "daily"]),
            item(["id": 2, "name": "B", "quality": " Top ", "useFrequency": "rare"]),
            item(["id": 3, "name": "C", "quality": "Med"]),
            item(["id": 4, "name": "D", "quality": "budget"]),
            item(["id": 5, "name": "E", "quality": ""]),
            item(["id": 6, "name": "F", "quality": "vintage"]),
        ]
        func ids(_ quality: InventoryQualityFilter, usage: InventoryUsageFilter = .all) -> [Int] {
            InventoryFilter.apply(items: rated, usage: usage, quality: quality, sortKey: .name, ascending: true).map(\.id)
        }
        XCTAssertEqual(ids(.all), [1, 2, 3, 4, 5, 6])
        XCTAssertEqual(ids(.high), [1, 2])
        XCTAssertEqual(ids(.medium), [3])
        XCTAssertEqual(ids(.low), [4])
        XCTAssertEqual(ids(.unrated), [5, 6])
        XCTAssertEqual(ids(.high, usage: .heavy), [1])
    }
}

final class ModelDecodingTests: XCTestCase {
    private let decoder = JSONDecoder()

    func testDecodesEveryAPIModel() throws {
        let userJSON = #"{"id":1,"email":"a@b.com","name":"Ada","currency":"EUR","plan":"free","hasPassword":false}"#
        let user = try decoder.decode(User.self, from: Data(userJSON.utf8))
        XCTAssertEqual(user.currency, "EUR")
        XCTAssertFalse(user.hasPassword)

        let profileJSON = #"{"user":\#(userJSON),"stats":{"totalItems":5,"ownedCount":3,"purgatoryCount":1,"offloadedCount":1,"wishlistCount":2}}"#
        let profile = try decoder.decode(ProfileResponse.self, from: Data(profileJSON.utf8))
        XCTAssertEqual(profile.stats.offloadedCount, 1)

        let statsJSON = #"{"ownedItems":3,"totalValueOwned":150,"totalSpent":200,"lifetimeSalesEarnings":40,"neverUsed":1,"idleOver90Days":2}"#
        let stats = try decoder.decode(MoneyStats.self, from: Data(statsJSON.utf8))
        XCTAssertEqual(stats.totalValueOwned, 150)

        let wishJSON = #"{"id":9,"name":"Kettle","category":"kitchen","subcategory":"Tea","price":45,"url":"https://a.example","notes":"Nice","priority":80,"cooldownDays":14,"photoPath":"u1-item-w9-1-t.jpg","createdAt":"2026-12-01","updatedAt":"2026-12-01"}"#
        let wishItem = try decoder.decode(WishlistItem.self, from: Data(wishJSON.utf8))
        XCTAssertEqual(wishItem.photoPath, "u1-item-w9-1-t.jpg")

        let wishlistRespJSON = #"{"items":[\#(wishJSON)],"avoided":{"total":30,"count":2}}"#
        let wishlistResp = try decoder.decode(WishlistResponse.self, from: Data(wishlistRespJSON.utf8))
        XCTAssertEqual(wishlistResp.items.count, 1)

        let removeJSON = #"{"ok":true,"avoidedId":null,"deletedItem":\#(wishJSON),"avoided":{"total":75,"count":3}}"#
        let removeResp = try decoder.decode(RemoveWishlistResponse.self, from: Data(removeJSON.utf8))
        XCTAssertEqual(removeResp.deletedItem?.id, 9)

        let restoreJSON = #"{"item":\#(wishJSON),"avoided":{"total":30,"count":2}}"#
        let restoreResp = try decoder.decode(WishlistItemResponse.self, from: Data(restoreJSON.utf8))
        XCTAssertEqual(restoreResp.item.id, 9)

        let itemJSON = #"{"id":4,"name":"Lamp","brand":"Flos","category":"home","subcategory":"Lighting","quality":"high","description":"","location":"Desk","purchaseDate":"2025-01-01","purgatoryDate":null,"offloadedDate":"2026-12-01","disposalAmount":null,"purchasePrice":100,"currentValue":80,"status":"closed","lastUsedAt":null,"useFrequency":"daily","photoPath":null,"createdAt":"2025-01-01","updatedAt":"2026-12-01"}"#
        let invItem = try decoder.decode(InventoryItem.self, from: Data(itemJSON.utf8))
        XCTAssertEqual(invItem.outcomeLabel, "Closed")

        let catJSON = #"{"categories":[{"category":"home","subcategories":["Lighting"]}]}"#
        let cats = try decoder.decode(CategoriesResponse.self, from: Data(catJSON.utf8))
        XCTAssertEqual(cats.categories.first?.subcategories, ["Lighting"])

        let providersJSON = #"{"google":true,"apple":false}"#
        let providers = try decoder.decode(AuthProvidersResponse.self, from: Data(providersJSON.utf8))
        XCTAssertEqual(providers, AuthProvidersResponse(google: true, apple: false))
    }
}

final class SessionKeychainTests: XCTestCase {
    func testRecordRoundTripAndInMemoryStore() throws {
        let server = URL(string: "https://gosmpl.app")!
        let record = SessionCookieRecord(
            name: "smpl_session",
            value: "tok-123",
            domain: "gosmpl.app",
            path: "/",
            expiresDate: Date().addingTimeInterval(3600),
            isSecure: true,
            isHTTPOnly: true
        )
        let data = try JSONEncoder().encode(record)
        let decoded = try JSONDecoder().decode(SessionCookieRecord.self, from: data)
        XCTAssertEqual(decoded, record)
        XCTAssertEqual(decoded.httpCookie?.value, "tok-123")

        let store = InMemorySessionStore()
        store.save(record, server: server)
        XCTAssertEqual(store.load(server: URL(string: "https://gosmpl.app/api/items")!), record)
        store.clear(server: server)
        XCTAssertNil(store.load(server: server))
    }

    func testAPIClientHydratesCookieFromTokenStore() {
        let server = URL(string: "http://127.0.0.1:4567")!
        let store = InMemorySessionStore()
        let record = SessionCookieRecord(
            name: "smpl_session",
            value: "hydrated-token",
            domain: "127.0.0.1",
            path: "/",
            expiresDate: Date().addingTimeInterval(3600)
        )
        store.save(record, server: server)

        let cookies = HTTPCookieStorage.shared
        for cookie in cookies.cookies ?? [] where cookie.name == "smpl_session" {
            cookies.deleteCookie(cookie)
        }
        let client = APIClient(baseURL: server, cookies: cookies, tokenStore: store)
        let hydrated = (cookies.cookies(for: server) ?? []).first { $0.name == "smpl_session" }
        XCTAssertEqual(hydrated?.value, "hydrated-token")
        client.clearCookies()
        XCTAssertNil(store.load(server: server))
    }

    #if canImport(Security)
    func testKeychainSessionStoreEntitlementFallbackAndRoundTrip() {
        var storage: [String: Data] = [:]
        let fakeOps = KeychainOps(
            copyMatching: { query, result in
                let dict = query as NSDictionary
                if dict[kSecAttrAccessGroup as String] != nil {
                    return errSecMissingEntitlement
                }
                guard let account = dict[kSecAttrAccount as String] as? String,
                      let data = storage[account] else {
                    return errSecItemNotFound
                }
                result?.pointee = data as CFData
                return errSecSuccess
            },
            add: { query, _ in
                let dict = query as NSDictionary
                if dict[kSecAttrAccessGroup as String] != nil {
                    return errSecMissingEntitlement
                }
                guard let account = dict[kSecAttrAccount as String] as? String,
                      let data = dict[kSecValueData as String] as? Data else {
                    return errSecParam
                }
                storage[account] = data
                return errSecSuccess
            },
            delete: { query in
                let dict = query as NSDictionary
                if dict[kSecAttrAccessGroup as String] != nil {
                    return errSecMissingEntitlement
                }
                guard let account = dict[kSecAttrAccount as String] as? String else {
                    return errSecParam
                }
                return storage.removeValue(forKey: account) == nil ? errSecItemNotFound : errSecSuccess
            }
        )

        let server = URL(string: "https://gosmpl.app")!
        let store = KeychainSessionStore(accessGroup: "group.test", ops: fakeOps)
        let record = SessionCookieRecord(
            name: "smpl_session",
            value: "tok-fallback",
            domain: "gosmpl.app",
            path: "/",
            expiresDate: Date().addingTimeInterval(3600),
            isSecure: true,
            isHTTPOnly: true
        )

        store.save(record, server: server)
        XCTAssertEqual(store.load(server: server), record)

        let expired = SessionCookieRecord(
            name: "smpl_session",
            value: "tok-expired",
            domain: "gosmpl.app",
            path: "/",
            expiresDate: Date().addingTimeInterval(-60),
            isSecure: true,
            isHTTPOnly: true
        )
        store.save(expired, server: server)
        XCTAssertNil(store.load(server: server))

        store.clear(server: server)
        XCTAssertNil(store.load(server: server))
        XCTAssertTrue(storage.isEmpty)
    }

    func testKeychainSessionStoreLiveSecItem() {
        let uniqueID = UUID().uuidString.lowercased()
        let server = URL(string: "https://keychain-\(uniqueID).smpl.invalid")!
        let store = KeychainSessionStore()
        defer { store.clear(server: server) }

        let record = SessionCookieRecord(
            name: "smpl_session",
            value: "live-tok-\(uniqueID)",
            domain: "keychain-\(uniqueID).smpl.invalid",
            path: "/",
            expiresDate: Date().addingTimeInterval(3600),
            isSecure: true,
            isHTTPOnly: true
        )

        let probeAccount = "probe-\(uniqueID)"
        let probeQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: KeychainSessionStore.service,
            kSecAttrAccount as String: probeAccount,
            kSecValueData as String: Data("probe".utf8),
        ]
        let probeStatus = SecItemAdd(probeQuery as CFDictionary, nil)
        if probeStatus != errSecMissingEntitlement {
            SecItemDelete(probeQuery as CFDictionary)
            store.save(record, server: server)
            XCTAssertEqual(store.load(server: server), record)
            store.clear(server: server)
            XCTAssertNil(store.load(server: server))
        } else {
            store.save(record, server: server)
            XCTAssertNil(store.load(server: server))
        }
    }
    #endif
}

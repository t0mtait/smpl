import XCTest
@testable import SmplCore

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

    func testAKeptLinkIsTakenOnce() {
        let defaults = UserDefaults(suiteName: "smpl.tests.\(UUID().uuidString)")!
        let link = SharedLink(url: "https://a.example/", text: "Boots")
        link.keep(in: defaults)
        XCTAssertEqual(SharedLink.takeKept(from: defaults), link)
        XCTAssertNil(SharedLink.takeKept(from: defaults))
    }

    func testTheWidgetShowsTheWaitThatEndsFirst() {
        let snapshot = WidgetSnapshot(
            currency: "USD", avoided: AvoidedTotals(total: 40, count: 1),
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
        XCTAssertEqual(PhotoPath.list("u1-item-2-170.jpg"), "/api/photos/u1-item-2-170.jpg")
    }

    func testServerAddresses() {
        XCTAssertEqual(AppConfig.serverURL("smpl.example")?.absoluteString, "https://smpl.example")
        XCTAssertEqual(AppConfig.serverURL(" http://localhost:3000 ")?.absoluteString, "http://localhost:3000")
        XCTAssertNil(AppConfig.serverURL(""))
        XCTAssertNil(AppConfig.serverURL("ftp://smpl.example"))
    }
}

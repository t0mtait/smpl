import SwiftUI
import WidgetKit

@main
struct SmplWidgets: WidgetBundle {
    var body: some Widget {
        WaitWidget()
    }
}

struct WaitWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.smpl.ios.wait", provider: WaitProvider()) { entry in
            WaitView(entry: entry)
                .containerBackground(Theme.paper, for: .widget)
                .widgetURL(URL(string: "smpl://wishlist"))
        }
        .configurationDisplayName("Money not spent")
        .description("What you saved by waiting, and what you decide next.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct WaitEntry: TimelineEntry {
    let date: Date
    /// `nil` when nobody is signed in.
    let snapshot: WidgetSnapshot?

    static let sample = WaitEntry(
        date: Date(),
        snapshot: WidgetSnapshot(currency: "USD", avoided: AvoidedTotals(total: 240, count: 3), wishlist: [])
    )
}

struct WaitProvider: TimelineProvider {
    func placeholder(in context: Context) -> WaitEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (WaitEntry) -> Void) {
        let saved = WidgetSnapshot.load()
        completion(saved == nil && context.isPreview ? .sample : WaitEntry(date: Date(), snapshot: saved))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WaitEntry>) -> Void) {
        Task {
            let now = Date()
            let snapshot = await latest()
            let calendar = Formatters.localCalendar
            // Days left change at midnight, with or without a connection.
            let midnights = (1...3).compactMap { calendar.date(byAdding: .day, value: $0, to: calendar.startOfDay(for: now)) }
            let entries = ([now] + midnights).map { WaitEntry(date: $0, snapshot: snapshot) }
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(6 * 3600))))
        }
    }

    /// The server's numbers, or what the app last saved.
    private func latest() async -> WidgetSnapshot? {
        guard let saved = WidgetSnapshot.load() else { return nil }
        guard let fresh = try? await AppConfig.makeClient().wishlist(), WidgetSnapshot.load() != nil else {
            return WidgetSnapshot.load() == nil ? nil : saved
        }
        let snapshot = WidgetSnapshot(currency: saved.currency, avoided: fresh.avoided, wishlist: fresh.items)
        snapshot.save()
        return snapshot
    }
}

struct WaitView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WaitEntry

    var body: some View {
        if let snapshot = entry.snapshot {
            if family == .systemMedium {
                HStack(alignment: .top, spacing: 16) {
                    saved(snapshot)
                    Rectangle().fill(Theme.line).frame(width: 1)
                    next(snapshot)
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    saved(snapshot)
                    Spacer(minLength: 6)
                    next(snapshot)
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 6) {
                Text("smpl.")
                    .font(Theme.display(22))
                    .foregroundStyle(Theme.ink)
                Text("Open the app to sign in.")
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    private func saved(_ snapshot: WidgetSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            label("Not spent")
            Text(Formatters.money(snapshot.avoidedTotal, currency: snapshot.currency))
                .font(Theme.display(26))
                .foregroundStyle(Theme.ink)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func next(_ snapshot: WidgetSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            label("Next up")
            if let next = snapshot.next(on: entry.date) {
                Text(next.name)
                    .font(Theme.sans(14, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(family == .systemMedium ? 2 : 1)
                Text(next.days == 0 ? "Ready to decide" : "\(next.days) \(next.days == 1 ? "day" : "days") left")
                    .font(Theme.sans(12))
                    .foregroundStyle(next.days == 0 ? Theme.accent : Theme.muted)
            } else {
                Text("Nothing waiting")
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func label(_ text: String) -> some View {
        Text(text.uppercased())
            .font(Theme.sans(10, weight: .semibold))
            .tracking(1.2)
            .foregroundStyle(Theme.muted)
    }
}

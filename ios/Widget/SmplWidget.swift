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
        StaticConfiguration(kind: "app.gosmpl.ios.wait", provider: WaitProvider()) { entry in
            WaitView(entry: entry)
                .containerBackground(Theme.paper, for: .widget)
                .widgetURL(URL(string: "smpl://wishlist"))
        }
        .configurationDisplayName("Next up")
        .description("The wishlist item to decide on next.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct WaitEntry: TimelineEntry {
    let date: Date
    /// `nil` when nobody is signed in.
    let snapshot: WidgetSnapshot?

    static let sample = WaitEntry(date: Date(), snapshot: .sample)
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

    /// The server's list, or what the app last saved.
    private func latest() async -> WidgetSnapshot? {
        guard let saved = WidgetSnapshot.load() else { return nil }
        guard let fresh = try? await AppConfig.makeClient().wishlist(), WidgetSnapshot.load() != nil else {
            return WidgetSnapshot.load() == nil ? nil : saved
        }
        let snapshot = WidgetSnapshot(wishlist: fresh.items)
        snapshot.save()
        return snapshot
    }
}

struct WaitView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WaitEntry

    var body: some View {
        if let snapshot = entry.snapshot {
            next(snapshot)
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

    private func next(_ snapshot: WidgetSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            label("Next up")
            if let next = snapshot.next(on: entry.date) {
                Text(next.name)
                    .font(Theme.display(22))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(family == .systemMedium ? 2 : 3)
                    .minimumScaleFactor(0.8)
                Text(next.days == 0 ? "Ready to decide" : "\(next.days) \(next.days == 1 ? "day" : "days") left")
                    .font(Theme.sans(12))
                    .foregroundStyle(next.days == 0 ? Theme.accent : Theme.muted)
            } else {
                Text("Nothing waiting")
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .combine)
    }

    private func label(_ text: String) -> some View {
        Text(text.uppercased())
            .font(Theme.sans(10, weight: .semibold))
            .tracking(1.2)
            .foregroundStyle(Theme.muted)
    }
}

import SwiftUI

struct WishlistView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var items: [WishlistItem] = []
    @State private var avoided = AvoidedTotals(total: 0, count: 0)
    @State private var error: String?
    @State private var loading = true
    @State private var showAdd = false
    @State private var pendingSkip: WishlistItem?
    @State private var pendingBuy: WishlistItem?

    var body: some View {
        NavigationStack {
            Group {
                if loading && items.isEmpty {
                    ProgressView().tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("MONEY NOT SPENT")
                                    .font(Theme.sans(11, weight: .semibold))
                                    .tracking(1.4)
                                    .foregroundStyle(Theme.muted)
                                Text(Formatters.money(avoided.total, currency: session.currency))
                                    .font(Theme.display(32))
                                    .foregroundStyle(Theme.ink)
                                Text(avoided.count == 1 ? "1 impulse you let pass" : "\(avoided.count) impulses you let pass")
                                    .font(Theme.sans(13))
                                    .foregroundStyle(Theme.muted)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .smplCard()

                            if let error {
                                ErrorBanner(message: error)
                            }

                            if items.isEmpty {
                                EmptyState(
                                    title: "Nothing waiting",
                                    message: "When an impulse hits, put it here and wait. The cooldown does the rest."
                                )
                            } else {
                                Text("WAITING")
                                    .font(Theme.sans(11, weight: .semibold))
                                    .tracking(1.4)
                                    .foregroundStyle(Theme.muted)
                                    .padding(.top, 4)

                                VStack(spacing: 0) {
                                    ForEach(items) { item in
                                        WishlistRow(item: item, currency: session.currency)
                                        HStack(spacing: 8) {
                                            Button("Skip") { pendingSkip = item }
                                                .font(Theme.sans(12, weight: .medium))
                                                .foregroundStyle(Theme.clay)
                                            Button("Bought") { pendingBuy = item }
                                                .font(Theme.sans(12, weight: .medium))
                                                .foregroundStyle(Theme.accent)
                                            Spacer()
                                        }
                                        .padding(.horizontal, 12)
                                        .padding(.bottom, 10)
                                        if item.id != items.last?.id {
                                            Divider().overlay(Theme.lineSoft)
                                        }
                                    }
                                }
                                .background(Theme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                                        .stroke(Theme.line, lineWidth: 1)
                                )
                            }
                        }
                        .padding(16)
                        .padding(.bottom, 28)
                    }
                    .safeAreaPadding(.bottom, 24)
                    .refreshable { await load() }
                }
            }
            .smplScreen()
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Wishlist")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAdd = true
                    } label: {
                        SmplIcon(name: "IconPlus", size: 20)
                            .foregroundStyle(Theme.ink)
                    }
                    .accessibilityLabel("Add to wishlist")
                }
            }
            .sheet(isPresented: $showAdd) {
                AddWishlistSheet { await load() }
            }
            .confirmationDialog("Skip this impulse?", isPresented: Binding(
                get: { pendingSkip != nil },
                set: { if !$0 { pendingSkip = nil } }
            ), titleVisibility: .visible) {
                Button("Skip — money not spent") {
                    if let item = pendingSkip {
                        Task { await skip(item) }
                    }
                }
                Button("Keep waiting", role: .cancel) { pendingSkip = nil }
            } message: {
                Text(pendingSkip.map { "\($0.name) leaves the wishlist. If it has a price, that amount is added to money not spent." } ?? "")
            }
            .confirmationDialog("Move this into inventory?", isPresented: Binding(
                get: { pendingBuy != nil },
                set: { if !$0 { pendingBuy = nil } }
            ), titleVisibility: .visible) {
                Button("I bought it") {
                    if let item = pendingBuy {
                        Task { await buy(item) }
                    }
                }
                Button("Not yet", role: .cancel) { pendingBuy = nil }
            } message: {
                Text(pendingBuy.map { "\($0.name) becomes an owned item. The wishlist price is kept as the purchase price when it was recorded." } ?? "")
            }
            .task { await load() }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let response = try await session.api.wishlist()
            items = response.items
            avoided = response.avoided
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            if APIClientError.isCancellation(error) { return }
            self.error = error.localizedDescription
        }
    }

    private func skip(_ item: WishlistItem) async {
        pendingSkip = nil
        do {
            if let totals = try await session.api.skipWishlistItem(id: item.id) {
                avoided = totals
            }
            items.removeAll { $0.id == item.id }
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func buy(_ item: WishlistItem) async {
        pendingBuy = nil
        do {
            _ = try await session.api.convertWishlistItem(id: item.id, purchasePrice: item.price)
            items.removeAll { $0.id == item.id }
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct WishlistRow: View {
    let item: WishlistItem
    let currency: String

    var body: some View {
        let waiting = Cooldown.daysWaiting(createdAt: item.createdAt)
        let remaining = Cooldown.remaining(createdAt: item.createdAt, cooldownDays: item.cooldownDays)
        let ready = Cooldown.isReady(createdAt: item.createdAt, cooldownDays: item.cooldownDays)
        let progress = Cooldown.progress(createdAt: item.createdAt, cooldownDays: item.cooldownDays)

        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .font(Theme.sans(18, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                HStack(spacing: 8) {
                    MoneyText(value: item.price, currency: currency)
                    CategoryTag(category: item.category, subcategory: item.subcategory)
                }
                Text(ready ? "Cooldown done · ready to decide" : "\(remaining)d left · \(waiting)d waiting")
                    .font(Theme.sans(12))
                    .foregroundStyle(ready ? Theme.accent : Theme.muted)
                if !item.notes.isEmpty {
                    Text(item.notes)
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.muted)
                        .lineLimit(2)
                }
            }
            Spacer(minLength: 8)
            ProgressRing(
                progress: progress,
                label: "\(Int((progress * 100).rounded()))%",
                complete: ready
            )
        }
        .padding(12)
    }
}

struct AddWishlistSheet: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.dismiss) private var dismiss
    var onSaved: () async -> Void

    @State private var name = ""
    @State private var priceText = ""
    @State private var url = ""
    @State private var notes = ""
    @State private var cooldownDays = 30
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("The impulse")
                        .font(Theme.display(24))
                        .foregroundStyle(Theme.ink)
                    SmplField(title: "What are you tempted to buy?", text: $name)
                    SmplField(title: "Price (leave blank if unknown)", text: $priceText, keyboard: .decimalPad)
                    SmplField(title: "Store link", text: $url, keyboard: .URL)
                        .textInputAutocapitalization(.never)
                    SmplField(title: "Notes", text: $notes)
                    HStack {
                        Text("Cooldown")
                            .font(Theme.sans(14))
                            .foregroundStyle(Theme.ink)
                        Spacer()
                        Stepper("\(cooldownDays) days", value: $cooldownDays, in: 1...365)
                            .font(Theme.sans(14))
                    }
                    if let error {
                        ErrorBanner(message: error)
                    }
                    SmplPrimaryButton(
                        title: "Add",
                        busy: busy,
                        disabled: name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                        action: { Task { await save() } }
                    )
                }
                .padding(20)
            }
            .smplScreen()
            .navigationTitle("Wait on it")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .font(Theme.sans(14))
                }
            }
        }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        let trimmedPrice = priceText.trimmingCharacters(in: .whitespacesAndNewlines)
        var price: Double? = nil
        if !trimmedPrice.isEmpty {
            guard let parsed = Double(trimmedPrice), parsed >= 0 else {
                error = "Price must be a number, or left blank if you do not know it."
                return
            }
            price = parsed
        }
        do {
            _ = try await session.api.addWishlistItem(
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                price: price,
                url: url.trimmingCharacters(in: .whitespacesAndNewlines),
                notes: notes.trimmingCharacters(in: .whitespacesAndNewlines),
                cooldownDays: cooldownDays
            )
            await onSaved()
            dismiss()
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

extension AvoidedTotals {
    init(total: Double, count: Int) {
        self.total = total
        self.count = count
    }
}

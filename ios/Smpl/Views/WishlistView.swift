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
                    List {
                        Section {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("Money not spent")
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(Theme.muted)
                                Text(Formatters.money(avoided.total, currency: session.currency))
                                    .font(.system(size: 28, weight: .semibold, design: .serif))
                                    .foregroundStyle(Theme.ink)
                                Text(avoided.count == 1 ? "1 impulse you let pass" : "\(avoided.count) impulses you let pass")
                                    .font(.footnote)
                                    .foregroundStyle(Theme.muted)
                            }
                            .padding(.vertical, 4)
                            .listRowBackground(Theme.card)
                        }

                        if let error {
                            Section {
                                ErrorBanner(message: error)
                                    .listRowBackground(Color.clear)
                                    .listRowInsets(EdgeInsets())
                            }
                        }

                        if items.isEmpty {
                            Section {
                                EmptyState(
                                    title: "Nothing waiting",
                                    message: "When an impulse hits, put it here and wait. The cooldown does the rest."
                                )
                                .listRowBackground(Color.clear)
                            }
                        } else {
                            Section("Waiting") {
                                ForEach(items) { item in
                                    WishlistRow(item: item, currency: session.currency)
                                        .listRowBackground(Theme.card)
                                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                            Button("Skip") { pendingSkip = item }
                                                .tint(Theme.clay)
                                            Button("Bought") { pendingBuy = item }
                                                .tint(Theme.accent)
                                        }
                                }
                            }
                        }
                    }
                    .scrollContentBackground(.hidden)
                    .refreshable { await load() }
                }
            }
            .paperBackground()
            .navigationTitle("Wishlist")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Sign out") {
                        Task { await session.signOut() }
                    }
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAdd = true
                    } label: {
                        Image(systemName: "plus")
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
                    .font(.body.weight(.medium))
                    .foregroundStyle(Theme.ink)
                HStack(spacing: 8) {
                    MoneyText(value: item.price, currency: currency)
                    CategoryChip(category: item.category, subcategory: item.subcategory)
                }
                Text(ready ? "Cooldown done · ready to decide" : "\(remaining)d left · \(waiting)d waiting")
                    .font(.caption)
                    .foregroundStyle(ready ? Theme.accent : Theme.muted)
                if !item.notes.isEmpty {
                    Text(item.notes)
                        .font(.caption)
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
        .padding(.vertical, 4)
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
            Form {
                Section("The impulse") {
                    TextField("What are you tempted to buy?", text: $name)
                    TextField("Price (leave blank if unknown)", text: $priceText)
                        .keyboardType(.decimalPad)
                    TextField("Store link", text: $url)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                    TextField("Notes", text: $notes, axis: .vertical)
                        .lineLimit(2...4)
                    Stepper("Cooldown: \(cooldownDays) days", value: $cooldownDays, in: 1...365)
                }
                if let error {
                    Section { ErrorBanner(message: error) }
                }
            }
            .scrollContentBackground(.hidden)
            .paperBackground()
            .navigationTitle("Wait on it")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { Task { await save() } }
                        .disabled(busy || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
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

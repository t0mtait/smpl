import SwiftUI

struct PurgatoryView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var items: [InventoryItem] = []
    @State private var error: String?
    @State private var loading = true
    @State private var pendingKeep: InventoryItem?
    @State private var pendingLetGo: InventoryItem?

    private var parked: [InventoryItem] {
        items.filter(\.isPurgatory).sorted { lhs, rhs in
            (lhs.purgatoryDate ?? "") < (rhs.purgatoryDate ?? "")
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if loading && items.isEmpty {
                    ProgressView().tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    List {
                        Section {
                            Text("Park what you are unsure about. After 30 days, keep it or let it go.")
                                .font(.footnote)
                                .foregroundStyle(Theme.muted)
                                .listRowBackground(Color.clear)
                        }

                        if let error {
                            Section {
                                ErrorBanner(message: error)
                                    .listRowBackground(Color.clear)
                                    .listRowInsets(EdgeInsets())
                            }
                        }

                        if parked.isEmpty {
                            Section {
                                EmptyState(
                                    title: "Purgatory is empty",
                                    message: "Move something from inventory when you are not sure you still need it."
                                )
                                .listRowBackground(Color.clear)
                            }
                        } else {
                            Section {
                                ForEach(parked) { item in
                                    NavigationLink(value: item) {
                                        PurgatoryRow(item: item, currency: session.currency)
                                    }
                                    .listRowBackground(Theme.card)
                                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                        Button("Let go") { pendingLetGo = item }
                                            .tint(Theme.clay)
                                        Button("Keep") { pendingKeep = item }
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
            .navigationTitle("Purgatory")
            .navigationDestination(for: InventoryItem.self) { item in
                ItemDetailView(item: item, currency: session.currency)
            }
            .confirmationDialog("Keep this item?", isPresented: Binding(
                get: { pendingKeep != nil },
                set: { if !$0 { pendingKeep = nil } }
            ), titleVisibility: .visible) {
                Button("Return to inventory") {
                    if let item = pendingKeep {
                        Task { await keep(item) }
                    }
                }
                Button("Leave in Purgatory", role: .cancel) { pendingKeep = nil }
            }
            .sheet(item: $pendingLetGo) { item in
                LetGoSheet(item: item) {
                    await load()
                }
            }
            .task { await load() }
            .onAppear { Task { await load() } }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            items = try await session.api.items()
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func keep(_ item: InventoryItem) async {
        pendingKeep = nil
        do {
            _ = try await session.api.keepFromPurgatory(id: item.id)
            await load()
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct PurgatoryRow: View {
    let item: InventoryItem
    let currency: String

    var body: some View {
        let days = max(0, Formatters.daysSince(item.purgatoryDate) ?? 0)
        let progress = min(Double(days) / Double(Cooldown.purgatoryDays), 1)
        let done = days >= Cooldown.purgatoryDays

        HStack(spacing: 12) {
            ItemPhotoView(photoPath: item.photoPath)
            VStack(alignment: .leading, spacing: 4) {
                Text(item.name)
                    .font(.body.weight(.medium))
                    .foregroundStyle(Theme.ink)
                CategoryChip(category: item.category)
                Text(done ? "Time to decide" : "\(Cooldown.purgatoryDays - days)d left")
                    .font(.caption)
                    .foregroundStyle(done ? Theme.clay : Theme.muted)
            }
            Spacer()
            MoneyText(value: item.currentValue, currency: currency)
            ProgressRing(
                progress: progress,
                label: "\(days)",
                complete: done,
                completeColor: Theme.clay
            )
        }
        .padding(.vertical, 2)
    }
}

struct LetGoSheet: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.dismiss) private var dismiss
    let item: InventoryItem
    var onDone: () async -> Void

    @State private var disposition: Disposition = .donated
    @State private var amountText = ""
    @State private var notes = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(item.name)
                        .font(.headline)
                    Picker("How it left", selection: $disposition) {
                        ForEach(Disposition.allCases) { value in
                            Text(value.label).tag(value)
                        }
                    }
                    if disposition == .sold {
                        TextField("Sale amount (blank if unknown)", text: $amountText)
                            .keyboardType(.decimalPad)
                    }
                    TextField("Notes", text: $notes, axis: .vertical)
                } footer: {
                    Text("A blank sale amount stays unknown. Zero means it left for free.")
                }
                if let error {
                    Section { ErrorBanner(message: error) }
                }
            }
            .scrollContentBackground(.hidden)
            .paperBackground()
            .navigationTitle("Let it go")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Confirm") { Task { await save() } }
                        .disabled(busy)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func save() async {
        busy = true
        defer { busy = false }
        var amount: Double? = nil
        let trimmed = amountText.trimmingCharacters(in: .whitespacesAndNewlines)
        if disposition == .sold, !trimmed.isEmpty {
            guard let parsed = Double(trimmed), parsed >= 0 else {
                error = "Sale amount must be a number, or left blank if unknown."
                return
            }
            amount = parsed
        }
        do {
            _ = try await session.api.offload(
                id: item.id,
                disposition: disposition,
                amount: amount,
                date: Formatters.todayLocal(),
                notes: notes
            )
            await onDone()
            dismiss()
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

import SwiftUI

struct PurgatoryView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @State private var pendingKeep: InventoryItem?
    @State private var pendingLetGo: InventoryItem?

    private var parked: [InventoryItem] {
        library.items.filter(\.isPurgatory).sorted { lhs, rhs in
            (lhs.purgatoryDate ?? "") < (rhs.purgatoryDate ?? "")
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if !library.hasLoaded && library.error == nil {
                    ProgressView().tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            Text("Park what you are unsure about. After 30 days, keep it or let it go.")
                                .font(Theme.sans(13))
                                .foregroundStyle(Theme.muted)

                            if let error = library.error {
                                ErrorBanner(message: error)
                            }

                            if parked.isEmpty {
                                EmptyState(
                                    title: "Purgatory is empty",
                                    message: "Move something from inventory when you are not sure you still need it."
                                )
                            } else {
                                VStack(spacing: 0) {
                                    ForEach(parked) { item in
                                        NavigationLink(value: item.id) {
                                            PurgatoryRow(item: item, currency: session.currency)
                                        }
                                        .buttonStyle(.plain)
                                        HStack(spacing: 8) {
                                            Button {
                                                pendingKeep = item
                                            } label: {
                                                HStack(spacing: 4) {
                                                    SmplIcon(name: "IconUndo", size: 14)
                                                    Text("Keep")
                                                }
                                            }
                                            .font(Theme.sans(12, weight: .medium))
                                            .foregroundStyle(Theme.accent)
                                            Button {
                                                pendingLetGo = item
                                            } label: {
                                                HStack(spacing: 4) {
                                                    SmplIcon(name: "IconTrash", size: 14)
                                                    Text("Let go")
                                                }
                                            }
                                            .font(Theme.sans(12, weight: .medium))
                                            .foregroundStyle(Theme.clay)
                                            Spacer()
                                        }
                                        .padding(.horizontal, 12)
                                        .padding(.bottom, 10)
                                        if item.id != parked.last?.id {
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
                    .refreshable { await library.refresh() }
                }
            }
            .smplScreen()
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Purgatory")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
            }
            .navigationDestination(for: Int.self) { ItemDetailView(itemID: $0) }
            .confirmationDialog("Keep this item?", isPresented: Binding(
                get: { pendingKeep != nil },
                set: { if !$0 { pendingKeep = nil } }
            ), titleVisibility: .visible) {
                Button("Return to inventory") {
                    if let item = pendingKeep {
                        Task { await library.keep(item) }
                    }
                }
                Button("Leave in Purgatory", role: .cancel) { pendingKeep = nil }
            }
            .sheet(item: $pendingLetGo) { LetGoSheet(item: $0) }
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

        HStack(alignment: .top, spacing: 12) {
            ItemPhotoView(photoPath: item.photoPath)
            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .font(Theme.sans(18, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                CategoryTag(category: item.category, subcategory: item.subcategory)
                Text(done ? "Time to decide" : "\(Cooldown.purgatoryDays - days)d left")
                    .font(Theme.sans(12))
                    .foregroundStyle(done ? Theme.clay : Theme.muted)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 6) {
                MoneyText(value: item.currentValue, currency: currency)
                ProgressRing(
                    progress: progress,
                    label: "\(days)",
                    complete: done,
                    completeColor: Theme.clay
                )
            }
        }
        .padding(12)
        .contentShape(Rectangle())
    }
}

struct LetGoSheet: View {
    @EnvironmentObject private var library: LibraryStore
    @Environment(\.dismiss) private var dismiss
    let item: InventoryItem

    @State private var disposition: Disposition = .donated
    @State private var amountText = ""
    @State private var notes = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(item.name)
                        .font(Theme.display(24))
                        .foregroundStyle(Theme.ink)
                    Text("HOW IT LEFT")
                        .font(Theme.sans(11, weight: .semibold))
                        .tracking(1.2)
                        .foregroundStyle(Theme.muted)
                    LazyVGrid(
                        columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)],
                        spacing: 8
                    ) {
                        ForEach(Disposition.allCases) { value in
                            Button {
                                disposition = value
                            } label: {
                                Text(value.label)
                                    .font(Theme.sans(13, weight: .medium))
                                    .foregroundStyle(disposition == value ? Theme.brandFg : Theme.inkSoft)
                                    .frame(maxWidth: .infinity)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 8)
                                    .background(disposition == value ? Theme.brand : Theme.wash)
                                    .clipShape(Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    if disposition == .sold {
                        SmplField(title: "Sale amount (blank if unknown)", text: $amountText, keyboard: .decimalPad)
                        Text("A blank sale amount stays unknown. Zero means it left for free.")
                            .font(Theme.sans(12))
                            .foregroundStyle(Theme.muted)
                    }
                    SmplField(title: "Notes", text: $notes)
                    if let error {
                        ErrorBanner(message: error)
                    }
                    SmplPrimaryButton(title: "Confirm", busy: busy, action: { Task { await save() } })
                }
                .padding(20)
            }
            .smplScreen()
            .navigationTitle("Let it go")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .font(Theme.sans(14))
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func save() async {
        busy = true
        defer { busy = false }
        let parsed: Double?? = disposition == .sold ? Money.parse(amountText).amount : .some(nil)
        guard let amount = parsed else {
            error = "Sale amount must be a number, or left blank if unknown."
            return
        }
        do {
            try await library.offload(item, disposition: disposition, amount: amount, notes: notes.trimmed)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

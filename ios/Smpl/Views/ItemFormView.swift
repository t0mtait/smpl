import PhotosUI
import SwiftUI

/// Adds an item, or edits one.
struct ItemFormView: View {
    @EnvironmentObject private var library: LibraryStore
    @Environment(\.dismiss) private var dismiss

    /// The item as last saved. Set after a save whose photo failed, so trying
    /// again does not add the item twice.
    @State private var saved: InventoryItem?
    @State private var original: ItemDraft
    @State private var draft: ItemDraft
    @State private var photo: UIImage?
    @State private var picked: PhotosPickerItem?
    @State private var showCamera = false
    @State private var error: String?
    @State private var busy = false
    private let isNew: Bool

    init(item: InventoryItem?) {
        let start = item.map { ItemDraft(item: $0) } ?? ItemDraft()
        isNew = item == nil
        _saved = State(initialValue: item)
        _original = State(initialValue: start)
        _draft = State(initialValue: start)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let error {
                        ErrorBanner(message: error)
                    }
                    photoCard
                    basicsCard
                    moneyCard
                    SmplPrimaryButton(title: isNew ? "Add item" : "Save", busy: busy, disabled: !draft.canSave) {
                        Task { await save() }
                    }
                }
                .padding(16)
            }
            .scrollDismissesKeyboard(.interactively)
            .smplScreen()
            .navigationTitle(isNew ? "Add an item" : "Edit item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(isNew && saved != nil ? "Done" : "Cancel") { dismiss() }
                        .font(Theme.sans(14))
                }
            }
        }
        .interactiveDismissDisabled(busy || photo != nil || draft != original)
        .onChange(of: picked) { _, item in
            guard let item else { return }
            Task { await load(item) }
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraView { photo = $0 }
                .ignoresSafeArea()
        }
    }

    private var photoCard: some View {
        HStack(spacing: 14) {
            Group {
                if let photo {
                    Image(uiImage: photo)
                        .resizable()
                        .scaledToFill()
                } else if let path = saved?.photoPath, !path.isEmpty {
                    PhotoView(path: path, size: .list)
                } else {
                    ZStack {
                        Theme.wash
                        SmplIcon(name: "IconBox", size: 24)
                            .foregroundStyle(Theme.muted)
                    }
                }
            }
            .frame(width: 88, height: 88)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 12) {
                if CameraView.isAvailable {
                    Button("Take a photo") { showCamera = true }
                }
                PhotosPicker("Choose a photo", selection: $picked, matching: .images)
            }
            .font(Theme.sans(15, weight: .medium))
            .foregroundStyle(Theme.accent)
            Spacer()
        }
        .smplCard()
    }

    private var basicsCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            SmplField(title: "Name", text: $draft.name)
            SmplField(title: "Brand", text: $draft.brand)
            CategoryFields(category: $draft.category, subcategory: $draft.subcategory, groups: library.categories)
            HStack(spacing: 12) {
                SmplPicker(
                    title: "Usage",
                    selection: $draft.usage,
                    options: UsageOption.allCases,
                    label: \.label
                )
                SmplPicker(
                    title: "Quality",
                    selection: $draft.quality,
                    options: ["", "high", "medium", "low"],
                    label: { $0.isEmpty ? "None" : $0.capitalized }
                )
            }
            SmplField(title: "Location", text: $draft.location)
            SmplField(title: "Notes", text: $draft.notes, multiline: true)
        }
        .smplCard()
    }

    private var moneyCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                SmplField(title: "Paid", text: $draft.paid, keyboard: .decimalPad)
                SmplField(title: "Value", text: $draft.value, keyboard: .decimalPad)
            }
            Text("Leave a price blank if you do not know it. 0 means free.")
                .font(Theme.sans(12))
                .foregroundStyle(Theme.muted)
            QuarterFields(title: "Acquired", value: $draft.acquired)
            QuarterFields(title: saved?.isOffloaded == true ? "Offloaded" : "Planned replacement", value: $draft.replacement)
        }
        .smplCard()
    }

    private func load(_ item: PhotosPickerItem) async {
        if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) {
            photo = image
            error = nil
        } else {
            error = "That photo could not be opened. Try another one."
        }
        picked = nil
    }

    private func save() async {
        busy = true
        defer { busy = false }
        error = nil
        do {
            let body = try draft.body(changedFrom: saved == nil ? nil : original)
            let item: InventoryItem
            if let saved, body.isEmpty {
                item = saved
            } else {
                item = try await library.saveItem(id: saved?.id, body)
            }
            saved = item
            original = draft
            guard let photo else { return dismiss() }
            guard let upload = PhotoUpload(photo) else {
                error = "Saved, but that photo could not be read. Choose another one."
                return
            }
            do {
                try await library.uploadPhoto(itemID: item.id, upload)
                dismiss()
            } catch {
                self.error = "Saved, but the photo did not upload. Try again, or add it later."
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// A quarter and a year, as the web form has them.
private struct QuarterFields: View {
    let title: String
    @Binding var value: QuarterYear

    private var thisYear: Int { Formatters.localCalendar.component(.year, from: Date()) }

    private var years: [Int] {
        let range = Array((1950...(thisYear + 1)).reversed())
        guard let year = value.year, !range.contains(year) else { return range }
        return (range + [year]).sorted(by: >)
    }

    var body: some View {
        HStack(spacing: 12) {
            SmplPicker(
                title: title,
                selection: Binding(
                    get: { value.quarter },
                    set: { quarter in
                        // Like the web form: a quarter needs a year, and no quarter means no date.
                        value.year = quarter == nil ? nil : (value.year ?? thisYear)
                        value.quarter = quarter
                    }
                ),
                options: [nil, 1, 2, 3, 4],
                label: { quarter in
                    quarter.map { ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"][$0 - 1] } ?? "Not recorded"
                }
            )
            SmplPicker(
                title: "Year",
                selection: Binding(
                    get: { value.year },
                    set: { year in
                        value.quarter = year == nil ? nil : (value.quarter ?? 1)
                        value.year = year
                    }
                ),
                options: [nil] + years.map { Optional($0) },
                label: { year in year.map { String($0) } ?? "—" }
            )
        }
    }
}

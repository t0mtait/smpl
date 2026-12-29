import PhotosUI
import SwiftUI

struct WishlistView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var router: AppRouter
    @State private var showAdd = false
    @State private var pendingSkip: WishlistItem?
    @State private var pendingBuy: WishlistItem?

    private var items: [WishlistItem] { library.wishlist }
    private var avoided: AvoidedTotals { library.avoided }

    var body: some View {
        NavigationStack {
            Group {
                if !library.hasLoaded && library.error == nil {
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

                            if let error = library.error {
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
                                        NavigationLink(value: item.id) {
                                            WishlistRow(item: item, currency: session.currency)
                                        }
                                        .buttonStyle(.plain)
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
                    .refreshable { await library.refresh() }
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
            .navigationDestination(for: Int.self) { WishDetailView(itemID: $0) }
            .sheet(isPresented: $showAdd) { WishFormView(item: nil) }
            .sheet(item: $router.sharedLink) { WishFormView(item: nil, link: $0) }
            .confirmationDialog("Skip this impulse?", isPresented: Binding(
                get: { pendingSkip != nil },
                set: { if !$0 { pendingSkip = nil } }
            ), titleVisibility: .visible) {
                Button("Skip — money not spent") {
                    if let item = pendingSkip {
                        Task { await library.skip(item) }
                    }
                }
                Button("Remove without counting", role: .destructive) {
                    if let item = pendingSkip {
                        Task { await library.deleteWish(item) }
                    }
                }
                Button("Keep waiting", role: .cancel) { pendingSkip = nil }
            } message: {
                Text(pendingSkip.map { "\($0.name) leaves the wishlist. If it has a price, skipping adds that amount to money not spent." } ?? "")
            }
            .confirmationDialog("Move this into inventory?", isPresented: Binding(
                get: { pendingBuy != nil },
                set: { if !$0 { pendingBuy = nil } }
            ), titleVisibility: .visible) {
                Button("I bought it") {
                    if let item = pendingBuy {
                        Task { await library.buy(item) }
                    }
                }
                Button("Not yet", role: .cancel) { pendingBuy = nil }
            } message: {
                Text(pendingBuy.map { "\($0.name) becomes an owned item. The wishlist price is kept as the purchase price when it was recorded." } ?? "")
            }
        }
    }
}

private struct WishlistRow: View {
    let item: WishlistItem
    let currency: String
    var showsNotes = true

    var body: some View {
        let waiting = Cooldown.daysWaiting(createdAt: item.createdAt)
        let remaining = Cooldown.remaining(createdAt: item.createdAt, cooldownDays: item.cooldownDays)
        let ready = Cooldown.isReady(createdAt: item.createdAt, cooldownDays: item.cooldownDays)
        let progress = Cooldown.progress(createdAt: item.createdAt, cooldownDays: item.cooldownDays)

        HStack(alignment: .top, spacing: 12) {
            if item.photoPath?.isEmpty == false {
                ItemPhotoView(photoPath: item.photoPath)
            }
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
                if showsNotes, !item.notes.isEmpty {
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
        .contentShape(Rectangle())
    }
}

struct WishDetailView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    let itemID: Int

    @State private var editing = false
    @State private var confirmSkip = false
    @State private var confirmBuy = false
    @State private var showPhoto = false

    var body: some View {
        Group {
            if let item = library.wish(itemID) {
                content(item)
            } else {
                EmptyState(title: "Decided", message: "This is not on your wishlist any more.")
                    .smplScreen()
            }
        }
        // Skipped or bought: go back to the list.
        .onChange(of: library.wish(itemID) == nil) { _, gone in
            if gone { dismiss() }
        }
    }

    private func content(_ item: WishlistItem) -> some View {
        ScrollView {
            VStack(spacing: 16) {
                if let error = library.error {
                    ErrorBanner(message: error)
                }
                if let path = item.photoPath, !path.isEmpty {
                    Button { showPhoto = true } label: {
                        PhotoView(path: path, size: .full, contentMode: .fill)
                            .frame(maxWidth: .infinity)
                            .frame(height: 240)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Photo of \(item.name)")
                    .accessibilityHint("Shows it full screen")
                    .fullScreenCover(isPresented: $showPhoto) { FullPhotoView(path: path, name: item.name) }
                }
                WishlistRow(item: item, currency: session.currency, showsNotes: false)
                    .background(Theme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(Theme.line, lineWidth: 1)
                    )
                if !item.notes.isEmpty {
                    Text(item.notes)
                        .font(Theme.sans(14))
                        .foregroundStyle(Theme.inkSoft)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .smplCard()
                }
                if let url = AppConfig.serverURL(item.url) {
                    button("Open store page", icon: "IconExternalLink", color: Theme.ink, background: Theme.wash) {
                        openURL(url)
                    }
                }
                HStack(spacing: 12) {
                    button("Skip", icon: "IconUndo", color: Theme.clay, background: Theme.claySoft) { confirmSkip = true }
                    button("Bought", icon: "IconCheck", color: Theme.accent, background: Theme.accentSoft) { confirmBuy = true }
                }
            }
            .padding(16)
        }
        .smplScreen()
        .navigationTitle(item.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { editing = true }
                    .font(Theme.sans(15, weight: .medium))
            }
        }
        .sheet(isPresented: $editing) { WishFormView(item: item) }
        .confirmationDialog("Skip this impulse?", isPresented: $confirmSkip, titleVisibility: .visible) {
            Button("Skip — money not spent") { Task { await library.skip(item) } }
            Button("Remove without counting", role: .destructive) { Task { await library.deleteWish(item) } }
            Button("Keep waiting", role: .cancel) {}
        }
        .confirmationDialog("Move this into inventory?", isPresented: $confirmBuy, titleVisibility: .visible) {
            Button("I bought it") { Task { await library.buy(item) } }
            Button("Not yet", role: .cancel) {}
        }
    }

    private func button(_ title: String, icon: String, color: Color, background: Color, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            HStack(spacing: 8) {
                SmplIcon(name: icon, size: 16)
                Text(title)
                    .font(Theme.sans(15, weight: .medium))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .foregroundStyle(color)
            .background(background)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

/// Adds a wish, or edits one.
struct WishFormView: View {
    @EnvironmentObject private var library: LibraryStore
    @Environment(\.dismiss) private var dismiss
    private let isNew: Bool
    @State private var saved: WishlistItem?
    @State private var original: WishlistDraft
    @State private var draft: WishlistDraft
    @State private var photo: UIImage?
    @State private var picked: PhotosPickerItem?
    @State private var showCamera = false
    @State private var error: String?
    @State private var busy = false

    init(item: WishlistItem?, link: SharedLink? = nil) {
        let start = item.map { WishlistDraft(item: $0) } ?? WishlistDraft(name: link?.title ?? "", url: link?.url ?? "")
        isNew = item == nil
        _saved = State(initialValue: item)
        _original = State(initialValue: start)
        _draft = State(initialValue: start)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let error {
                        ErrorBanner(message: error)
                    }
                    photoCard
                    WishlistFields(draft: $draft, groups: library.categories)
                    SmplPrimaryButton(
                        title: isNew ? "Add" : "Save",
                        busy: busy,
                        disabled: !draft.canSave,
                        action: { Task { await save() } }
                    )
                }
                .padding(20)
            }
            .scrollDismissesKeyboard(.interactively)
            .smplScreen()
            .navigationTitle(isNew ? "Wait on it" : "Edit")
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
            let item: WishlistItem
            if let saved, body.isEmpty {
                item = saved
            } else {
                item = try await library.saveWish(id: saved?.id, body)
            }
            saved = item
            original = draft
            guard let photo else { return dismiss() }
            guard let upload = PhotoUpload(photo) else {
                error = "Saved, but that photo could not be read. Choose another one."
                return
            }
            do {
                _ = try await library.uploadWishlistPhoto(wishID: item.id, upload)
                dismiss()
            } catch {
                self.error = "Saved, but the photo did not upload. Try again, or add it later."
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

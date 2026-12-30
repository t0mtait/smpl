import PhotosUI
import SwiftUI

struct WishlistView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var router: AppRouter
    @State private var showAdd = false
    @State private var pendingRemove: WishlistItem?
    @State private var pendingBuy: WishlistItem?
    @State private var selection: Set<Int> = []
    @State private var opened: Int?
    @State private var confirmRemove = false
    @State private var confirmBuy = false

    private var items: [WishlistItem] { library.wishlist }
    private var chosen: [WishlistItem] { items.filter { selection.contains($0.id) } }

    var body: some View {
        NavigationStack {
            Group {
                if !library.hasLoaded && library.error == nil {
                    ProgressView().tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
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
                                        SelectableRow(id: item.id, selection: $selection) {
                                            opened = item.id
                                        } content: {
                                            WishlistRow(item: item, currency: session.currency)
                                        }
                                        if selection.isEmpty {
                                            HStack(spacing: 16) {
                                                Button("Add to inventory") { pendingBuy = item }
                                                    .font(Theme.sans(12, weight: .medium))
                                                    .foregroundStyle(Theme.accent)
                                                    .buyDialog([item], isPresented: $pendingBuy.holds(item), library: library)
                                                Button("Remove") { pendingRemove = item }
                                                    .font(Theme.sans(12, weight: .medium))
                                                    .foregroundStyle(Theme.danger)
                                                    .removeDialog([item], isPresented: $pendingRemove.holds(item), library: library)
                                                Spacer()
                                            }
                                            .padding(.horizontal, 12)
                                            .padding(.bottom, 10)
                                        }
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
                    Text(selection.isEmpty ? "Wishlist" : "\(selection.count) selected")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
                if selection.isEmpty {
                    ProfileButton()
                    ToolbarItem(placement: .topBarTrailing) {
                        Button {
                            showAdd = true
                        } label: {
                            SmplIcon(name: "IconPlus", size: 20)
                                .foregroundStyle(Theme.ink)
                        }
                        .accessibilityLabel("Add to wishlist")
                    }
                } else {
                    SelectionToolbar(selection: $selection, visible: items.map(\.id))
                }
            }
            .navigationDestination(item: $opened) { WishDetailView(itemID: $0) }
            .sheet(isPresented: $showAdd) { WishFormView(item: nil) }
            .sheet(item: $router.sharedLink) { WishFormView(item: nil, link: $0) }
        }
        .selectionBar($selection, visible: items.map(\.id)) {
            SelectionButton(title: "Add to inventory", icon: "IconCheck", color: Theme.accent, background: Theme.accentSoft) {
                confirmBuy = true
            }
            .buyDialog(chosen, isPresented: $confirmBuy, library: library)
            SelectionButton(title: "Remove", icon: "IconTrash", color: Theme.danger, background: Theme.dangerSoft) {
                confirmRemove = true
            }
            .removeDialog(chosen, isPresented: $confirmRemove, library: library)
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
    @State private var confirmRemove = false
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
        // Removed or bought: go back to the list.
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
                    button("Add to inventory", icon: "IconCheck", color: Theme.accent, background: Theme.accentSoft) { confirmBuy = true }
                        .buyDialog([item], isPresented: $confirmBuy, library: library)
                    button("Remove", icon: "IconTrash", color: Theme.danger, background: Theme.dangerSoft) { confirmRemove = true }
                        .removeDialog([item], isPresented: $confirmRemove, library: library)
                }
            }
            .padding(16)
        }
        .safeAreaPadding(.bottom, SmplTabBar.height)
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
    }

    private func button(_ title: String, icon: String, color: Color, background: Color, perform: @escaping () -> Void) -> some View {
        SelectionButton(title: title, icon: icon, color: color, background: background, action: perform)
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

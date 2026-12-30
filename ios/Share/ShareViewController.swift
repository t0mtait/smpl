import LinkPresentation
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WidgetKit

/// "GoSMPL" in the share sheet: puts a product link on the wishlist.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let model = ShareModel(
            input: extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? [],
            close: { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }
        )
        let host = UIHostingController(rootView: ShareView(model: model))
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
    }
}

@MainActor
final class ShareModel: ObservableObject {
    enum Phase {
        case loading, ready, signedOut
    }

    @Published var phase = Phase.loading
    @Published var draft = WishlistDraft()
    @Published var groups = CategoryGroup.defaults
    @Published var error: String?
    @Published var busy = false

    let close: () -> Void
    private let input: [NSExtensionItem]
    private let api = AppConfig.makeClient()
    private var link = SharedLink(url: nil, text: nil)

    init(input: [NSExtensionItem], close: @escaping () -> Void) {
        self.input = input
        self.close = close
    }

    func load() async {
        link = await readLink()
        draft = WishlistDraft(name: link.title, url: link.url)
        do {
            guard try await api.sessionUser() != nil else { return keepForLater() }
            groups = try await api.categories()
        } catch APIClientError.notSignedIn {
            return keepForLater()
        } catch {
            // Offline. The form still opens, and saving explains the problem.
        }
        phase = .ready
        if draft.name.isEmpty, let title = await pageTitle(), draft.name.isEmpty {
            draft.name = title
        }
    }

    func save() async {
        busy = true
        defer { busy = false }
        do {
            _ = try await api.addWishlistItem(draft.body(changedFrom: nil))
            WidgetCenter.shared.reloadAllTimelines()
            close()
        } catch APIClientError.notSignedIn {
            keepForLater()
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// The app opens its add form with this link after sign-in.
    private func keepForLater() {
        link.keep()
        phase = .signedOut
    }

    private func readLink() async -> SharedLink {
        var url: String?
        var text = input.compactMap { $0.attributedContentText?.string ?? $0.attributedTitle?.string }.first
        for provider in input.flatMap({ $0.attachments ?? [] }) {
            if url == nil, provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
               let found = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL,
               found.scheme == "http" || found.scheme == "https" {
                url = found.absoluteString
            } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                      let found = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String,
                      text?.isEmpty != false || url == nil {
                text = found
            }
        }
        return SharedLink(url: url, text: text)
    }

    /// Apps that share only a link: ask the page for its title.
    private func pageTitle() async -> String? {
        guard let url = AppConfig.serverURL(link.url) else { return nil }
        let provider = LPMetadataProvider()
        provider.timeout = 8
        return try? await provider.startFetchingMetadata(for: url).title
    }
}

struct ShareView: View {
    @StateObject var model: ShareModel

    var body: some View {
        NavigationStack {
            Group {
                switch model.phase {
                case .loading:
                    ProgressView()
                        .tint(Theme.accent)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                case .signedOut:
                    VStack(spacing: 8) {
                        Text("Sign in first")
                            .font(Theme.display(22))
                            .foregroundStyle(Theme.ink)
                        Text("Open the GoSMPL app and sign in. This link is kept and will be waiting there.")
                            .font(Theme.sans(14))
                            .foregroundStyle(Theme.muted)
                            .multilineTextAlignment(.center)
                    }
                    .padding(32)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                case .ready:
                    form
                }
            }
            .smplScreen()
            .navigationTitle("Wait on it")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(model.phase == .signedOut ? "Done" : "Cancel") { model.close() }
                }
            }
        }
        .tint(Theme.accent)
        .task { await model.load() }
    }

    private var form: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let error = model.error {
                    ErrorBanner(message: error)
                }
                WishlistFields(draft: $model.draft, groups: model.groups)
                SmplPrimaryButton(title: "Add to wishlist", busy: model.busy, disabled: !model.draft.canSave) {
                    Task { await model.save() }
                }
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

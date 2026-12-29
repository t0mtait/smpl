import SwiftUI
import UIKit

enum PhotoSize: String {
    /// The small copy the server keeps for lists.
    case list
    case full
}

/// Photos already shown, so scrolling and going back do not load them again.
@MainActor
enum PhotoCache {
    private static let images: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.totalCostLimit = 64 * 1024 * 1024
        return cache
    }()

    static func image(_ path: String, _ size: PhotoSize) -> UIImage? {
        images.object(forKey: key(path, size))
    }

    static func load(_ path: String, _ size: PhotoSize, api: APIClient) async -> UIImage? {
        if let cached = image(path, size) { return cached }
        let small = size == .list
        let data: Data
        if let diskData = PhotoCacheStore.shared.read(path: path, small: small) {
            data = diskData
        } else if let fetched = try? await api.photoData(path: path, small: small) {
            PhotoCacheStore.shared.write(fetched, path: path, small: small)
            data = fetched
        } else {
            return nil
        }
        guard let decoded = UIImage(data: data) else { return nil }
        // An older photo has no small copy, so a list gets the full one: shrink it.
        let limit: CGFloat = small ? 192 : 1600
        let image = await decoded.byPreparingThumbnail(ofSize: decoded.size.fitting(limit)) ?? decoded
        images.setObject(image, forKey: key(path, size), cost: Int(image.size.width * image.size.height * 4))
        return image
    }

    static func clear() {
        images.removeAllObjects()
        PhotoCacheStore.shared.clear()
    }

    private static func key(_ path: String, _ size: PhotoSize) -> NSString {
        "\(size.rawValue):\(path)" as NSString
    }
}

struct PhotoView: View {
    @EnvironmentObject private var session: SessionStore
    let path: String
    let size: PhotoSize
    var contentMode: ContentMode = .fill
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            Theme.wash
            if let image {
                // An overlay, so a wide photo cannot stretch the layout.
                Color.clear.overlay {
                    Image(uiImage: image)
                        .resizable()
                        .aspectRatio(contentMode: contentMode)
                }
            } else if failed || size == .list {
                SmplIcon(name: "IconBox", size: 16)
                    .foregroundStyle(Theme.muted)
            } else {
                ProgressView().tint(Theme.accent)
            }
        }
        .clipped()
        .task(id: path) {
            image = PhotoCache.image(path, size)
            failed = false
            guard image == nil else { return }
            image = await PhotoCache.load(path, size, api: session.api)
            failed = image == nil
        }
    }
}

/// The small photo in a list row.
struct ItemPhotoView: View {
    let photoPath: String?

    var body: some View {
        Group {
            if let photoPath, !photoPath.isEmpty {
                PhotoView(path: photoPath, size: .list)
            } else {
                ZStack {
                    Theme.wash
                    SmplIcon(name: "IconBox", size: 16)
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .frame(width: 44, height: 44)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(Theme.lineSoft, lineWidth: 1)
        )
        .accessibilityHidden(true)
    }
}

struct FullPhotoView: View {
    @Environment(\.dismiss) private var dismiss
    let path: String
    let name: String

    var body: some View {
        NavigationStack {
            PhotoView(path: path, size: .full, contentMode: .fit)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .smplScreen()
                .navigationTitle(name)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") { dismiss() }
                    }
                }
        }
    }
}

extension CGSize {
    /// The same shape, no longer than `limit` on its long side. Never larger.
    func fitting(_ limit: CGFloat) -> CGSize {
        let scale = min(1, limit / max(width, height, 1))
        return CGSize(width: max(1, (width * scale).rounded()), height: max(1, (height * scale).rounded()))
    }
}

extension PhotoUpload {
    /// Shrinks a chosen photo the way the web app does, and makes its small copy.
    init?(_ image: UIImage) {
        guard let jpeg = image.drawn(in: image.size.fitting(1600)).jpegData(compressionQuality: 0.82) else { return nil }
        let side = CGFloat(Self.thumbSize)
        let scale = side / max(1, min(image.size.width, image.size.height))
        let scaled = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let square = image.drawn(
            in: CGSize(width: side, height: side),
            at: CGRect(x: (side - scaled.width) / 2, y: (side - scaled.height) / 2, width: scaled.width, height: scaled.height)
        )
        self.init(jpeg: jpeg, thumb: square.jpegData(compressionQuality: 0.8))
    }
}

private extension UIImage {
    /// Redraws upright at one pixel per point, on white.
    func drawn(in size: CGSize, at rect: CGRect? = nil) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            draw(in: rect ?? CGRect(origin: .zero, size: size))
        }
    }
}

/// The system camera.
struct CameraView: UIViewControllerRepresentable {
    static var isAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    @Environment(\.dismiss) private var dismiss
    let onPhoto: (UIImage) -> Void

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let parent: CameraView

        init(_ parent: CameraView) {
            self.parent = parent
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { parent.onPhoto(image) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}

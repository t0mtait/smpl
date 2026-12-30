import Foundation

enum PhotoPath {
    static func full(_ path: String) -> String {
        "/api/photos/\((path as NSString).lastPathComponent)"
    }

    /// The small copy for lists, or the photo itself when it has none.
    /// Names with a small copy end in `-t` or `-tw` before the extension; see lib/photo-names.ts.
    static func list(_ path: String) -> String {
        let hasThumb = path.range(of: #"^u\d+-item-w?\d+-\d+-(t|tw)\.[a-z0-9]+$"#, options: .regularExpression) != nil
        return hasThumb ? "\(full(path))/thumb" : full(path)
    }
}

/// The multipart body of a photo upload.
struct PhotoUpload {
    static let thumbSize = 96
    static let thumbMaxBytes = 20 * 1024

    let jpeg: Data
    let thumb: Data?

    func body(boundary: String) -> Data {
        var data = Data()
        func part(_ name: String, _ content: Data) {
            data.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"; filename=\"\(name).jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
            data.append(content)
            data.append(Data("\r\n".utf8))
        }
        part("photo", jpeg)
        if let thumb, thumb.count <= Self.thumbMaxBytes { part("thumb", thumb) }
        data.append(Data("--\(boundary)--\r\n".utf8))
        return data
    }
}

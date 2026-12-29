import Foundation

/// Disk cache for downloaded item and wishlist photos, bounded by total byte size.
final class PhotoCacheStore: @unchecked Sendable {
    static let defaultMaxBytes = 100 * 1024 * 1024

    static var defaultDirectory: URL {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return caches.appendingPathComponent("smpl-photos", isDirectory: true)
    }

    static let shared = PhotoCacheStore()

    let directory: URL
    let maxBytes: Int
    private let lock = NSLock()

    init(directory: URL = defaultDirectory, maxBytes: Int = defaultMaxBytes) {
        self.directory = directory
        self.maxBytes = maxBytes
    }

    /// Maps `(path, small)` to a safe flat filename, rejecting traversal or empty paths.
    static func cacheFilename(path: String, small: Bool) -> String? {
        let trimmed = path.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              !trimmed.contains("/"),
              !trimmed.contains("\\"),
              !trimmed.contains("..") else {
            return nil
        }
        let component = (trimmed as NSString).lastPathComponent
        guard !component.isEmpty, component != ".", component != ".." else {
            return nil
        }
        return "\(small ? "list" : "full")-\(component)"
    }

    func fileURL(path: String, small: Bool) -> URL? {
        guard let name = Self.cacheFilename(path: path, small: small) else { return nil }
        return directory.appendingPathComponent(name, isDirectory: false)
    }

    func read(path: String, small: Bool) -> Data? {
        lock.lock()
        defer { lock.unlock() }
        guard let url = fileURL(path: path, small: small),
              FileManager.default.fileExists(atPath: url.path) else {
            return nil
        }
        guard let data = try? Data(contentsOf: url) else { return nil }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        return data
    }

    func write(_ data: Data, path: String, small: Bool) {
        lock.lock()
        defer { lock.unlock() }
        guard let url = fileURL(path: path, small: small) else { return }
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: url, options: .atomic)
        pruneIfNeeded()
    }

    func clear() {
        lock.lock()
        defer { lock.unlock() }
        guard let items = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) else {
            return
        }
        for item in items {
            try? FileManager.default.removeItem(at: item)
        }
    }

    private func pruneIfNeeded() {
        let keys: [URLResourceKey] = [.isRegularFileKey, .fileSizeKey, .contentModificationDateKey]
        guard let urls = try? FileManager.default.contentsOfDirectory(
            at: directory,
            includingPropertiesForKeys: keys,
            options: [.skipsHiddenFiles]
        ) else {
            return
        }

        struct Entry {
            let url: URL
            let size: Int
            let modified: Date
        }

        var entries: [Entry] = []
        var total = 0
        for url in urls {
            guard let values = try? url.resourceValues(forKeys: Set(keys)),
                  values.isRegularFile == true else { continue }
            let size = values.fileSize ?? 0
            let modified = values.contentModificationDate ?? .distantPast
            entries.append(Entry(url: url, size: size, modified: modified))
            total += size
        }

        guard total > maxBytes else { return }
        entries.sort { $0.modified < $1.modified }
        for entry in entries {
            guard total > maxBytes else { break }
            if (try? FileManager.default.removeItem(at: entry.url)) != nil {
                total -= entry.size
            }
        }
    }
}

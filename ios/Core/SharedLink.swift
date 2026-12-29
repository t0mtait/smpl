import Foundation

/// A product link from the share sheet.
struct SharedLink: Codable, Equatable, Identifiable {
    private static let key = "smpl.pendingLink"

    var url: String
    var title: String

    var id: String { url }

    /// Shop apps often share one text with the product name and the link in it.
    init(url: String?, text: String?) {
        let text = (text ?? "").trimmed
        let found = text.range(of: #"https?://[^\s<>"]+"#, options: [.regularExpression, .caseInsensitive])
        self.url = (url ?? found.map { String(text[$0]) } ?? "").trimmed
        var rest = text
        if let found { rest.removeSubrange(found) }
        let line = rest.split(whereSeparator: \.isNewline).map { String($0).trimmed }.first { !$0.isEmpty } ?? ""
        title = String(line.trimmingCharacters(in: CharacterSet(charactersIn: " -–|:")).prefix(200))
    }

    /// Kept for the app when the share sheet could not save, for example signed out.
    func keep(in defaults: UserDefaults = AppConfig.defaults) {
        defaults.set(try? JSONEncoder().encode(self), forKey: Self.key)
    }

    static func takeKept(from defaults: UserDefaults = AppConfig.defaults) -> SharedLink? {
        guard let data = defaults.data(forKey: key) else { return nil }
        defaults.removeObject(forKey: key)
        return try? JSONDecoder().decode(SharedLink.self, from: data)
    }
}

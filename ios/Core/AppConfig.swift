import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// What the app, the share extension and the widget have in common.
enum AppConfig {
    static let appGroup = "group.app.smpl.ios"
    static let defaultServer = "https://gosmpl.app"
    static let serverKey = "smpl.serverURL"

    /// The app group, or this process alone if the build has no app group.
    static var groupAvailable: Bool {
        #if canImport(Darwin)
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) != nil
        #else
        return false
        #endif
    }

    static let defaults: UserDefaults = groupAvailable ? (UserDefaults(suiteName: appGroup) ?? .standard) : .standard

    static let cookies: HTTPCookieStorage = {
        #if canImport(Darwin)
        if groupAvailable { return HTTPCookieStorage.sharedCookieStorage(forGroupContainerIdentifier: appGroup) }
        #endif
        return .shared
    }()

    /// The chosen server. A `-smpl.serverURL <address>` launch argument wins.
    static var server: String {
        get {
            let stored = UserDefaults.standard.string(forKey: serverKey) ?? defaults.string(forKey: serverKey)
            // 0.1 saved this address for everyone, so it was not a choice.
            guard let stored, stored != "http://127.0.0.1:3000" else { return defaultServer }
            return stored
        }
        set {
            for store in [UserDefaults.standard, defaults] {
                if newValue == defaultServer {
                    store.removeObject(forKey: serverKey)
                } else {
                    store.set(newValue, forKey: serverKey)
                }
            }
        }
    }

    /// An http(s) address with a host, or nil. A bare host gets https.
    static func serverURL(_ text: String) -> URL? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let candidate = trimmed.contains("://") ? trimmed : "https://\(trimmed)"
        guard let url = URL(string: candidate), url.scheme == "http" || url.scheme == "https",
              let host = url.host, !host.isEmpty else { return nil }
        return url
    }

    static func makeClient() -> APIClient {
        APIClient(baseURL: serverURL(server) ?? URL(string: defaultServer)!, cookies: cookies)
    }
}

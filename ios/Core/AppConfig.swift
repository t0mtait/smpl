import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// What the app, the share extension and the widget have in common.
enum AppConfig {
    static let appGroup = "group.app.gosmpl.ios"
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

    static var keychainAccessGroup: String? {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "SmplKeychainAccessGroup") as? String else {
            return nil
        }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    /// An http(s) address with a host, or nil. A bare host gets https.
    static func serverURL(_ text: String) -> URL? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              trimmed.rangeOfCharacter(from: .whitespacesAndNewlines) == nil else {
            return nil
        }

        let candidate: String
        if trimmed.contains("://") {
            candidate = trimmed
        } else if let colon = trimmed.firstIndex(of: ":") {
            // Only treat `<host>:<port>...` as a bare host; schemes like `mailto:a@b` are rejected.
            let afterColon = trimmed[trimmed.index(after: colon)...]
            guard let first = afterColon.first, first.isNumber else { return nil }
            candidate = "https://\(trimmed)"
        } else {
            candidate = "https://\(trimmed)"
        }

        guard var components = URLComponents(string: candidate),
              let scheme = components.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = components.host,
              !host.isEmpty,
              host != ".",
              !host.hasPrefix("."),
              !host.hasSuffix(".") else {
            return nil
        }
        components.scheme = scheme
        return components.url
    }

    static func legalURL(path: String, base: String = server) -> URL? {
        guard let baseURL = serverURL(base) else { return nil }
        let normalized = path.hasPrefix("/") ? path : "/\(path)"
        return URL(string: normalized, relativeTo: baseURL)?.absoluteURL
    }

    static func makeClient() -> APIClient {
        let url = serverURL(server) ?? URL(string: defaultServer)!
        #if canImport(Security)
        let store: SessionTokenStore? = KeychainSessionStore(accessGroup: keychainAccessGroup)
        #else
        let store: SessionTokenStore? = nil
        #endif
        return APIClient(baseURL: url, cookies: cookies, tokenStore: store)
    }
}

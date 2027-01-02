import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(Security)
import Security
#endif

struct SessionCookieRecord: Codable, Equatable {
    let name: String
    let value: String
    let domain: String
    let path: String
    let expiresDate: Date?
    let isSecure: Bool
    let isHTTPOnly: Bool

    init(
        name: String,
        value: String,
        domain: String,
        path: String = "/",
        expiresDate: Date? = nil,
        isSecure: Bool = false,
        isHTTPOnly: Bool = true
    ) {
        self.name = name
        self.value = value
        self.domain = domain
        self.path = path
        self.expiresDate = expiresDate
        self.isSecure = isSecure
        self.isHTTPOnly = isHTTPOnly
    }

    init?(cookie: HTTPCookie) {
        guard !cookie.name.isEmpty, !cookie.value.isEmpty, !cookie.domain.isEmpty else { return nil }
        self.init(
            name: cookie.name,
            value: cookie.value,
            domain: cookie.domain,
            path: cookie.path.isEmpty ? "/" : cookie.path,
            expiresDate: cookie.expiresDate,
            isSecure: cookie.isSecure,
            isHTTPOnly: cookie.isHTTPOnly
        )
    }

    var isExpired: Bool {
        if let expiresDate { return expiresDate <= Date() }
        return false
    }

    var httpCookie: HTTPCookie? {
        var props: [HTTPCookiePropertyKey: Any] = [
            .name: name,
            .value: value,
            .domain: domain,
            .path: path,
        ]
        if let expiresDate {
            props[.expires] = expiresDate
        }
        if isSecure {
            props[.secure] = "TRUE"
        }
        return HTTPCookie(properties: props)
    }
}

protocol SessionTokenStore: AnyObject {
    func load(server: URL) -> SessionCookieRecord?
    func save(_ record: SessionCookieRecord, server: URL)
    func clear(server: URL)
}

enum SessionStoreKey {
    static func account(for server: URL) -> String {
        let scheme = (server.scheme ?? "https").lowercased()
        let host = (server.host ?? server.absoluteString).lowercased()
        let defaultPort = scheme == "https" ? 443 : 80
        let port = server.port ?? defaultPort
        return "\(scheme)://\(host):\(port)"
    }
}

final class InMemorySessionStore: SessionTokenStore {
    private let lock = NSLock()
    private var records: [String: SessionCookieRecord] = [:]

    func load(server: URL) -> SessionCookieRecord? {
        lock.lock()
        defer { lock.unlock() }
        let key = SessionStoreKey.account(for: server)
        guard let record = records[key] else { return nil }
        if record.isExpired {
            records.removeValue(forKey: key)
            return nil
        }
        return record
    }

    func save(_ record: SessionCookieRecord, server: URL) {
        lock.lock()
        defer { lock.unlock() }
        records[SessionStoreKey.account(for: server)] = record
    }

    func clear(server: URL) {
        lock.lock()
        defer { lock.unlock() }
        records.removeValue(forKey: SessionStoreKey.account(for: server))
    }
}

#if canImport(Security)
struct KeychainOps {
    var copyMatching: (CFDictionary, UnsafeMutablePointer<CFTypeRef?>?) -> OSStatus
    var add: (CFDictionary, UnsafeMutablePointer<CFTypeRef?>?) -> OSStatus
    var delete: (CFDictionary) -> OSStatus

    static let live = KeychainOps(
        copyMatching: { SecItemCopyMatching($0, $1) },
        add: { SecItemAdd($0, $1) },
        delete: { SecItemDelete($0) }
    )
}

final class KeychainSessionStore: SessionTokenStore {
    static let service = "app.gosmpl.ios.session"

    private let accessGroup: String?
    private let ops: KeychainOps
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    init(accessGroup: String? = nil, ops: KeychainOps = .live) {
        self.accessGroup = accessGroup
        self.ops = ops
    }

    func load(server: URL) -> SessionCookieRecord? {
        let account = SessionStoreKey.account(for: server)
        if let record = read(account: account, useAccessGroup: accessGroup != nil) {
            return record.isExpired ? nil : record
        }
        return nil
    }

    func save(_ record: SessionCookieRecord, server: URL) {
        guard let data = try? encoder.encode(record) else { return }
        let account = SessionStoreKey.account(for: server)
        write(data: data, account: account, useAccessGroup: accessGroup != nil)
    }

    func clear(server: URL) {
        let account = SessionStoreKey.account(for: server)
        if accessGroup != nil {
            _ = ops.delete(baseQuery(account: account, useAccessGroup: true) as CFDictionary)
        }
        _ = ops.delete(baseQuery(account: account, useAccessGroup: false) as CFDictionary)
    }

    private func read(account: String, useAccessGroup: Bool) -> SessionCookieRecord? {
        var query = baseQuery(account: account, useAccessGroup: useAccessGroup)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var result: CFTypeRef?
        let status = ops.copyMatching(query as CFDictionary, &result)
        if status == errSecMissingEntitlement, useAccessGroup {
            return read(account: account, useAccessGroup: false)
        }
        guard status == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return try? decoder.decode(SessionCookieRecord.self, from: data)
    }

    private func write(data: Data, account: String, useAccessGroup: Bool) {
        let query = baseQuery(account: account, useAccessGroup: useAccessGroup)
        let delStatus = ops.delete(query as CFDictionary)
        if delStatus == errSecMissingEntitlement, useAccessGroup {
            write(data: data, account: account, useAccessGroup: false)
            return
        }

        var addQuery = query
        addQuery[kSecValueData as String] = data
        addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let addStatus = ops.add(addQuery as CFDictionary, nil)
        if addStatus == errSecMissingEntitlement, useAccessGroup {
            write(data: data, account: account, useAccessGroup: false)
        }
    }

    private func baseQuery(account: String, useAccessGroup: Bool) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrAccount as String: account,
        ]
        if useAccessGroup, let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        return query
    }
}
#endif

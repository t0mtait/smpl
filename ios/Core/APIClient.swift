import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

enum APIClientError: LocalizedError {
    case invalidURL
    case notSignedIn
    case server(String)
    case network(String)
    case decoding

    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if let urlError = error as? URLError, urlError.code == .cancelled { return true }
        return false
    }

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "That server address is not a valid URL."
        case .notSignedIn:
            return "Sign in to continue."
        case .server(let message):
            return message
        case .network(let message):
            return message
        case .decoding:
            return "The server sent a response this app could not read."
        }
    }
}

final class APIClient {
    var baseURL: URL
    private let session: URLSession
    private let cookies: HTTPCookieStorage
    private let tokenStore: SessionTokenStore?
    private let decoder = JSONDecoder()

    init(baseURL: URL, cookies: HTTPCookieStorage = .shared, tokenStore: SessionTokenStore? = nil) {
        self.baseURL = baseURL
        self.cookies = cookies
        self.tokenStore = tokenStore
        let config = URLSessionConfiguration.default
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.httpCookieStorage = cookies
        config.timeoutIntervalForRequest = 20
        session = URLSession(configuration: config)
        cookies.cookieAcceptPolicy = .always
        hydrateSessionCookieFromStore()
    }

    func updateBaseURL(_ url: URL) {
        baseURL = url
        hydrateSessionCookieFromStore()
    }

    func clearCookies() {
        let host = baseURL.host ?? ""
        for cookie in cookies.cookies ?? []
        where cookie.domain.contains(host) || cookie.name == "smpl_session" || cookie.name == "declutter_session" {
            cookies.deleteCookie(cookie)
        }
        tokenStore?.clear(server: baseURL)
    }

    private func hydrateSessionCookieFromStore() {
        guard let tokenStore else { return }
        let existing = (cookies.cookies(for: baseURL) ?? []).first { $0.name == "smpl_session" }
        if existing != nil { return }
        if let record = tokenStore.load(server: baseURL), let cookie = record.httpCookie {
            cookies.setCookie(cookie)
        }
    }

    private func persistSessionCookieToStore() {
        guard let tokenStore else { return }
        let matching = (cookies.cookies(for: baseURL) ?? cookies.cookies ?? [])
            .first { cookie in
                guard cookie.name == "smpl_session", !cookie.value.isEmpty else { return false }
                if let exp = cookie.expiresDate, exp <= Date() { return false }
                guard let host = baseURL.host?.lowercased(), !host.isEmpty else { return true }
                let domain = cookie.domain.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
                return host == domain || host.hasSuffix(".\(domain)")
            }
        if let matching, let record = SessionCookieRecord(cookie: matching) {
            tokenStore.save(record, server: baseURL)
        }
    }

    func sessionUser() async throws -> User? {
        let response: SessionResponse = try await get("/api/auth/session")
        return response.user
    }

    func login(email: String, password: String) async throws -> User {
        let response: AuthResponse = try await post("/api/auth/login", body: [
            "email": email,
            "password": password,
        ])
        return response.user
    }

    func register(email: String, password: String, name: String) async throws -> User {
        let response: AuthResponse = try await post("/api/auth/register", body: [
            "email": email,
            "password": password,
            "name": name,
        ])
        return response.user
    }

    func logout() async throws {
        let _: OkResponse = try await post("/api/auth/session", body: [:], method: "DELETE")
        clearCookies()
    }

    func deleteAccount(confirmation: String, password: String?) async throws {
        var body: [String: Any] = ["confirmation": confirmation]
        if let password {
            body["password"] = password
        }
        let _: OkResponse = try await send(path: "/api/user/account", method: "DELETE", body: body)
        clearCookies()
    }

    func authProviders() async throws -> AuthProvidersResponse {
        try await get("/api/auth/providers")
    }

    func exchangeOAuthCode(_ code: String) async throws -> User {
        let response: AuthResponse = try await post("/api/auth/oauth/exchange", body: ["code": code])
        return response.user
    }

    func signInWithApple(identityToken: String, nonce: String, name: String?) async throws -> User {
        var body: [String: Any] = [
            "identityToken": identityToken,
            "nonce": nonce,
        ]
        if let name, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            body["name"] = name.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let response: AuthResponse = try await post("/api/auth/oauth/apple", body: body)
        return response.user
    }

    func profile() async throws -> ProfileResponse {
        try await get("/api/user/profile")
    }

    func updateProfile(
        name: String? = nil,
        email: String? = nil,
        currency: String? = nil,
        currentPassword: String? = nil,
        newPassword: String? = nil
    ) async throws -> User {
        var body: [String: Any] = [:]
        if let name { body["name"] = name }
        if let email { body["email"] = email }
        if let currency { body["currency"] = currency }
        if let currentPassword, !currentPassword.isEmpty { body["currentPassword"] = currentPassword }
        if let newPassword, !newPassword.isEmpty { body["newPassword"] = newPassword }
        let response: AuthResponse = try await send(path: "/api/user/profile", method: "PATCH", body: body)
        return response.user
    }

    func stats() async throws -> MoneyStats {
        try await get("/api/stats")
    }

    func wishlist() async throws -> WishlistResponse {
        try await get("/api/wishlist")
    }

    func addWishlistItem(_ body: [String: Any]) async throws -> WishlistItem {
        let response: WishlistItemResponse = try await post("/api/wishlist", body: body)
        return response.item
    }

    func updateWishlistItem(id: Int, _ body: [String: Any]) async throws -> WishlistItem {
        let response: WishlistItemResponse = try await send(path: "/api/wishlist/\(id)", method: "PATCH", body: body)
        return response.item
    }

    func uploadWishlistPhoto(wishID: Int, _ photo: PhotoUpload) async throws -> WishlistItem {
        let boundary = "smpl-\(UUID().uuidString)"
        let data = try await sendData(
            path: "/api/wishlist/\(wishID)/photo",
            method: "POST",
            content: photo.body(boundary: boundary),
            contentType: "multipart/form-data; boundary=\(boundary)"
        )
        return try decode(WishlistItemResponse.self, from: data).item
    }

    func categories() async throws -> [CategoryGroup] {
        let response: CategoriesResponse = try await get("/api/user/categories")
        return response.categories
    }

    func removeWishlistItem(id: Int, avoided: Bool = true) async throws -> SkipWishlistResponse {
        let path = avoided ? "/api/wishlist/\(id)" : "/api/wishlist/\(id)?avoided=false"
        return try await send(path: path, method: "DELETE")
    }

    func skipWishlistItem(id: Int) async throws -> AvoidedTotals? {
        try await removeWishlistItem(id: id, avoided: true).avoided
    }

    func restoreWishlistItem(_ item: WishlistItem, avoidedId: Int?) async throws -> RestoreWishlistResponse {
        var itemBody: [String: Any] = [
            "name": item.name,
            "category": item.category,
            "subcategory": item.subcategory,
            "url": item.url,
            "notes": item.notes,
            "priority": item.priority,
            "cooldownDays": item.cooldownDays,
            "createdAt": item.createdAt,
            "price": item.price ?? NSNull(),
        ]
        if let photoPath = item.photoPath {
            itemBody["photoPath"] = photoPath
        }
        var body: [String: Any] = ["item": itemBody]
        if let avoidedId {
            body["avoidedId"] = avoidedId
        }
        return try await post("/api/wishlist/restore", body: body)
    }

    func convertWishlistItem(id: Int, purchasePrice: Double?) async throws -> InventoryItem {
        var body: [String: Any] = [:]
        if let purchasePrice {
            body["purchasePrice"] = purchasePrice
        } else {
            body["purchasePrice"] = NSNull()
        }
        let response: ConvertResponse = try await post("/api/wishlist/\(id)/convert", body: body)
        return response.item
    }

    func items() async throws -> [InventoryItem] {
        let response: ItemsResponse = try await get("/api/items")
        return response.items
    }

    func createItem(_ body: [String: Any]) async throws -> InventoryItem {
        let response: ItemResponse = try await post("/api/items", body: body)
        return response.item
    }

    func updateItem(id: Int, _ body: [String: Any]) async throws -> InventoryItem {
        let response: ItemResponse = try await send(path: "/api/items/\(id)", method: "PATCH", body: body)
        return response.item
    }

    func uploadPhoto(itemID: Int, _ photo: PhotoUpload) async throws -> InventoryItem {
        let boundary = "smpl-\(UUID().uuidString)"
        let data = try await sendData(
            path: "/api/items/\(itemID)/photo",
            method: "POST",
            content: photo.body(boundary: boundary),
            contentType: "multipart/form-data; boundary=\(boundary)"
        )
        return try decode(ItemResponse.self, from: data).item
    }

    /// `date` is a local YYYY-MM-DD date, or nil for never used.
    func setLastUsed(id: Int, date: String?) async throws -> InventoryItem {
        try await updateItem(id: id, ["lastUsedAt": date ?? NSNull()])
    }

    func moveToPurgatory(id: Int) async throws -> InventoryItem {
        let response: ItemResponse = try await post("/api/items/\(id)/purgatory", body: [:])
        return response.item
    }

    func keepFromPurgatory(id: Int) async throws -> InventoryItem {
        let response: ItemResponse = try await send(path: "/api/items/\(id)/purgatory", method: "DELETE")
        return response.item
    }

    func restoreItem(id: Int) async throws -> InventoryItem {
        let response: ItemResponse = try await send(path: "/api/items/\(id)", method: "PUT", body: [:])
        return response.item
    }

    func offload(id: Int, disposition: Disposition, amount: Double?, date: String, notes: String) async throws -> InventoryItem {
        var body: [String: Any] = [
            "disposition": disposition.rawValue,
            "date": date,
            "notes": notes,
        ]
        if disposition == .sold {
            if let amount {
                body["amount"] = amount
            } else {
                body["amount"] = NSNull()
            }
        }
        let response: ItemResponse = try await post("/api/items/\(id)/offload", body: body)
        return response.item
    }

    /// The small copy for lists, or the full photo.
    func photoData(path: String, small: Bool) async throws -> Data {
        try await sendData(path: small ? PhotoPath.list(path) : PhotoPath.full(path), method: "GET")
    }

    private struct OkResponse: Codable {
        let ok: Bool?
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        try await send(path: path, method: "GET")
    }

    private func post<T: Decodable>(_ path: String, body: [String: Any], method: String = "POST") async throws -> T {
        try await send(path: path, method: method, body: body)
    }

    private func send<T: Decodable>(path: String, method: String, body: [String: Any]? = nil) async throws -> T {
        let content = try body.map { try JSONSerialization.data(withJSONObject: $0, options: []) }
        return try decode(T.self, from: await sendData(path: path, method: method, content: content))
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw APIClientError.decoding
        }
    }

    private func sendData(path: String, method: String, content: Data? = nil, contentType: String = "application/json") async throws -> Data {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
            throw APIClientError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let content {
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
            request.httpBody = content
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw error
        } catch {
            throw APIClientError.network("Could not reach smpl. Check your connection and try again.")
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIClientError.network("The server sent an unexpected response.")
        }

        #if canImport(FoundationNetworking)
        // Tests only: Foundation on Linux misses a lowercase set-cookie header.
        if let header = http.value(forHTTPHeaderField: "set-cookie") {
            HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: url).forEach(cookies.setCookie)
        }
        #endif

        // Signing in answers 401 for a wrong password, with its own message.
        if http.statusCode == 401,
           path != "/api/auth/login",
           path != "/api/auth/oauth/apple",
           path != "/api/auth/oauth/exchange" {
            throw APIClientError.notSignedIn
        }
        if !(200...299).contains(http.statusCode) {
            if let payload = try? decoder.decode(APIErrorBody.self, from: data), let message = payload.error, !message.isEmpty {
                throw APIClientError.server(message)
            }
            throw APIClientError.server("Request failed (\(http.statusCode)).")
        }
        persistSessionCookieToStore()
        return data
    }
}

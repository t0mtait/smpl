import Foundation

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
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    init(baseURL: URL) {
        self.baseURL = baseURL
        let config = URLSessionConfiguration.default
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.httpCookieStorage = HTTPCookieStorage.shared
        config.timeoutIntervalForRequest = 20
        self.session = URLSession(configuration: config)
        HTTPCookieStorage.shared.cookieAcceptPolicy = .always
    }

    func updateBaseURL(_ url: URL) {
        baseURL = url
    }

    func clearCookies() {
        guard let host = baseURL.host else { return }
        let cookies = HTTPCookieStorage.shared.cookies ?? []
        for cookie in cookies where cookie.domain.contains(host) || cookie.domain == host {
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
        // Host-only cookies for 127.0.0.1 / localhost.
        for cookie in cookies where cookie.name == "smpl_session" || cookie.name == "declutter_session" {
            HTTPCookieStorage.shared.deleteCookie(cookie)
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

    func profile() async throws -> ProfileResponse {
        try await get("/api/user/profile")
    }

    func updateProfile(
        name: String? = nil,
        email: String? = nil,
        currency: String? = nil,
        emailReminders: Bool? = nil,
        currentPassword: String? = nil,
        newPassword: String? = nil
    ) async throws -> User {
        var body: [String: Any] = [:]
        if let name { body["name"] = name }
        if let email { body["email"] = email }
        if let currency { body["currency"] = currency }
        if let emailReminders { body["emailReminders"] = emailReminders }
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

    func addWishlistItem(name: String, price: Double?, url: String, notes: String, cooldownDays: Int) async throws -> WishlistItem {
        var body: [String: Any] = [
            "name": name,
            "url": url,
            "notes": notes,
            "cooldownDays": cooldownDays,
            "category": "misc",
        ]
        if let price {
            body["price"] = price
        } else {
            body["price"] = NSNull()
        }
        let response: WishlistItemResponse = try await post("/api/wishlist", body: body)
        return response.item
    }

    func skipWishlistItem(id: Int) async throws -> AvoidedTotals? {
        let response: SkipWishlistResponse = try await send(
            path: "/api/wishlist/\(id)",
            method: "DELETE"
        )
        return response.avoided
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

    func moveToPurgatory(id: Int) async throws -> InventoryItem {
        let response: ItemResponse = try await post("/api/items/\(id)/purgatory", body: [:])
        return response.item
    }

    func keepFromPurgatory(id: Int) async throws -> InventoryItem {
        let response: ItemResponse = try await send(path: "/api/items/\(id)/purgatory", method: "DELETE")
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

    func photoData(path: String) async throws -> Data {
        let name = (path as NSString).lastPathComponent
        return try await sendData(path: "/api/photos/\(name)", method: "GET")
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
        let data = try await sendData(path: path, method: method, body: body)
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIClientError.decoding
        }
    }

    private func sendData(path: String, method: String, body: [String: Any]? = nil) async throws -> Data {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
            throw APIClientError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [])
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
            throw APIClientError.network("Could not reach the smpl server. Check the address and try again.")
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIClientError.network("The server sent an unexpected response.")
        }

        if http.statusCode == 401 {
            throw APIClientError.notSignedIn
        }
        if !(200...299).contains(http.statusCode) {
            if let payload = try? decoder.decode(APIErrorBody.self, from: data), let message = payload.error, !message.isEmpty {
                throw APIClientError.server(message)
            }
            throw APIClientError.server("Request failed (\(http.statusCode)).")
        }
        return data
    }
}

import Foundation
import SwiftUI

@MainActor
final class SessionStore: ObservableObject {
    @Published var user: User?
    @Published var isRestoring = true
    @Published var lastError: String?
    @Published var serverURLString: String

    let api: APIClient

    private let serverKey = "smpl.serverURL"

    init() {
        let stored = UserDefaults.standard.string(forKey: "smpl.serverURL") ?? "http://127.0.0.1:3000"
        serverURLString = stored
        let url = URL(string: stored) ?? URL(string: "http://127.0.0.1:3000")!
        api = APIClient(baseURL: url)
    }

    var currency: String { user?.currency ?? "USD" }
    var isSignedIn: Bool { user != nil }

    func restore() async {
        isRestoring = true
        defer { isRestoring = false }
        applyServerURL()
        do {
            user = try await api.sessionUser()
        } catch {
            user = nil
        }
    }

    func signIn(email: String, password: String) async -> Bool {
        lastError = nil
        applyServerURL()
        do {
            user = try await api.login(email: email, password: password)
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func register(email: String, password: String, name: String) async -> Bool {
        lastError = nil
        applyServerURL()
        do {
            user = try await api.register(email: email, password: password, name: name)
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func signOut() async {
        do {
            try await api.logout()
        } catch {
            api.clearCookies()
        }
        user = nil
    }

    func handleUnauthorized() {
        user = nil
        api.clearCookies()
    }

    func replaceUser(_ next: User) {
        user = next
    }

    private func applyServerURL() {
        let trimmed = serverURLString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed), url.scheme == "http" || url.scheme == "https", url.host != nil else {
            return
        }
        UserDefaults.standard.set(trimmed, forKey: serverKey)
        api.updateBaseURL(url)
    }
}

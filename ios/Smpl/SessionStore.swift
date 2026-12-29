import Foundation
import SwiftUI

@MainActor
final class SessionStore: ObservableObject {
    enum Phase: Equatable {
        case restoring
        /// smpl could not be reached, so whether the session is valid is unknown.
        case unreachable(String)
        case signedOut
        case signedIn
    }

    @Published private(set) var phase = Phase.restoring
    @Published private(set) var user: User?
    @Published private(set) var providers = AuthProvidersResponse(google: false, apple: false)
    @Published var lastError: String?
    @Published var serverURLString: String

    let api: APIClient

    init() {
        Self.adoptOldCookies()
        serverURLString = AppConfig.server
        api = AppConfig.makeClient()
    }

    var currency: String { user?.currency ?? "USD" }

    /// Only the server can end a session. Being offline does not.
    func restore() async {
        phase = .restoring
        do {
            if let user = try await api.sessionUser() {
                signedIn(user)
            } else {
                signedOut()
            }
        } catch APIClientError.notSignedIn {
            signedOut()
        } catch {
            if APIClientError.isCancellation(error) { return }
            phase = .unreachable(error.localizedDescription)
        }
    }

    func signIn(email: String, password: String) async -> Bool {
        lastError = nil
        guard applyServerURL() else { return false }
        do {
            signedIn(try await api.login(email: email, password: password))
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func register(email: String, password: String, name: String) async -> Bool {
        lastError = nil
        guard applyServerURL() else { return false }
        do {
            signedIn(try await api.register(email: email, password: password, name: name))
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func loadProviders() async {
        guard let url = AppConfig.serverURL(serverURLString) else {
            providers = AuthProvidersResponse(google: false, apple: false)
            return
        }
        do {
            providers = try await APIClient(baseURL: url, cookies: AppConfig.cookies).authProviders()
        } catch {
            if !APIClientError.isCancellation(error) {
                providers = AuthProvidersResponse(google: false, apple: false)
            }
        }
    }

    func prepareGoogleSignInURL() -> URL? {
        lastError = nil
        guard applyServerURL() else { return nil }
        return URL(string: "/api/auth/oauth/google?client=ios", relativeTo: api.baseURL)?.absoluteURL
    }

    func finishGoogleSignIn(callbackURL: URL) async -> Bool {
        lastError = nil
        let items = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let err = items.first(where: { $0.name == "error" })?.value, !err.isEmpty {
            lastError = err
            return false
        }
        guard let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
            lastError = "Google sign-in did not return an authorization code."
            return false
        }
        do {
            signedIn(try await api.exchangeOAuthCode(code))
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func signInWithApple(identityToken: String, nonce: String, name: String?) async -> Bool {
        lastError = nil
        guard applyServerURL() else { return false }
        do {
            signedIn(try await api.signInWithApple(identityToken: identityToken, nonce: nonce, name: name))
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func signOut() async {
        try? await api.logout()
        signedOut()
    }

    func deleteAccount(confirmation: String, password: String?) async throws {
        try await api.deleteAccount(confirmation: confirmation, password: password)
        signedOut()
    }

    func handleUnauthorized() {
        signedOut()
    }

    func replaceUser(_ next: User) {
        user = next
    }

    private func signedIn(_ next: User) {
        user = next
        phase = .signedIn
    }

    /// Nothing of the account may stay on the phone: no reminders, no widget, no cached photos.
    private func signedOut() {
        api.clearCookies()
        PhotoCache.clear()
        user = nil
        phase = .signedOut
        Notifications.removeAll()
        WidgetBridge.clear()
    }

    private func applyServerURL() -> Bool {
        guard let url = AppConfig.serverURL(serverURLString) else {
            lastError = APIClientError.invalidURL.localizedDescription
            return false
        }
        serverURLString = serverURLString.trimmed
        AppConfig.server = serverURLString
        api.updateBaseURL(url)
        return true
    }

    /// 0.1 kept the session where the share sheet and widget cannot read it.
    private static func adoptOldCookies() {
        guard AppConfig.groupAvailable else { return }
        for cookie in HTTPCookieStorage.shared.cookies ?? [] where cookie.name == "smpl_session" {
            AppConfig.cookies.setCookie(cookie)
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
    }
}

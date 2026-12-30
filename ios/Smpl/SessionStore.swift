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
    /// The three pages a new account sees.
    @Published var showIntroduction = false

    let api: APIClient

    init() {
        Self.adoptOldCookies()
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
        do {
            signedIn(try await api.login(email: email, password: password))
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func register(email: String, password: String) async -> Bool {
        lastError = nil
        do {
            signedIn(try await api.register(email: email, password: password), isNew: true)
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func loadProviders() async {
        do {
            providers = try await api.authProviders()
        } catch {
            if !APIClientError.isCancellation(error) {
                providers = AuthProvidersResponse(google: false, apple: false)
            }
        }
    }

    func prepareGoogleSignInURL() -> URL? {
        lastError = nil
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
            signedIn(try await api.exchangeOAuthCode(code), isNew: items.contains { $0.name == "new" })
            return true
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    func signInWithApple(identityToken: String, nonce: String, name: String?) async -> Bool {
        lastError = nil
        do {
            let response = try await api.signInWithApple(identityToken: identityToken, nonce: nonce, name: name)
            signedIn(response.user, isNew: response.created == true)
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

    private func signedIn(_ next: User, isNew: Bool = false) {
        user = next
        showIntroduction = isNew
        phase = .signedIn
    }

    /// Nothing of the account may stay on the phone: no reminders, no widget, no cached photos.
    private func signedOut() {
        api.clearCookies()
        PhotoCache.clear()
        user = nil
        showIntroduction = false
        phase = .signedOut
        Notifications.removeAll()
        WidgetBridge.clear()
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

import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit

enum SocialAuth {
    /// Generates a cryptographically random nonce string for Sign in with Apple.
    static func randomNonce(length: Int = 32) -> String {
        precondition(length > 0)
        var randomBytes = [UInt8](repeating: 0, count: length)
        let status = SecRandomCopyBytes(kSecRandomDefault, randomBytes.count, &randomBytes)
        let charset = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        if status == errSecSuccess {
            return String(randomBytes.map { charset[Int($0) % charset.count] })
        }
        return UUID().uuidString.replacingOccurrences(of: "-", with: "")
    }

    static func sha256Hex(_ input: String) -> String {
        let digest = SHA256.hash(data: Data(input.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    static func isCanceled(_ error: Error) -> Bool {
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            return true
        }
        if let webError = error as? ASWebAuthenticationSessionError, webError.code == .canceledLogin {
            return true
        }
        return false
    }
}

@MainActor
final class GoogleAuthPresenter: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = GoogleAuthPresenter()
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }

    func authenticate(url: URL, callbackScheme: String = "smpl") async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { callbackURL, error in
                if let error {
                    continuation.resume(throwing: error)
                } else if let callbackURL {
                    continuation.resume(returning: callbackURL)
                } else {
                    continuation.resume(throwing: APIClientError.server("Google sign-in did not complete."))
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            if !session.start() {
                continuation.resume(throwing: APIClientError.server("Could not start Google sign-in."))
            }
        }
    }
}

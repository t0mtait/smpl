import AuthenticationServices
import SwiftUI
import UIKit

struct SignInView: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.colorScheme) private var colorScheme
    @State private var email = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var name = ""
    @State private var creatingAccount = false
    @State private var busy = false
    @State private var appleNonce: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                VStack(spacing: 12) {
                    BrandMark(size: 56)
                    Text(creatingAccount ? "Create your account" : "Welcome back")
                        .font(Theme.display(32))
                        .foregroundStyle(Theme.ink)
                    Text(creatingAccount
                         ? "Your wishlist, inventory, and Purgatory belong to you alone."
                         : "Sign in to pick up where you left off.")
                        .font(Theme.sans(14))
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                }
                .padding(.top, 36)

                VStack(alignment: .leading, spacing: 14) {
                    if let error = session.lastError {
                        ErrorBanner(message: error)
                    }

                    if creatingAccount {
                        SmplField(title: "Name", text: $name)
                    }

                    SmplField(title: "Email", text: $email, keyboard: .emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textContentType(.username)

                    SmplField(title: "Password", text: $password, secure: true)
                        .textContentType(creatingAccount ? .newPassword : .password)

                    if creatingAccount {
                        SmplField(title: "Confirm password", text: $confirmation, secure: true)
                            .textContentType(.newPassword)
                        if SignUpRules.showsMismatch(password: password, confirmation: confirmation) {
                            Text("The passwords do not match.")
                                .font(Theme.sans(12))
                                .foregroundStyle(Theme.danger)
                        }
                    }

                    SmplPrimaryButton(
                        title: creatingAccount ? "Create account" : "Sign in",
                        busy: busy,
                        disabled: email.isEmpty || password.isEmpty || (creatingAccount && password != confirmation),
                        action: submit
                    )

                    if session.providers.apple || session.providers.google {
                        HStack(spacing: 10) {
                            Rectangle().fill(Theme.lineSoft).frame(height: 1)
                            Text("or")
                                .font(Theme.sans(12))
                                .foregroundStyle(Theme.muted)
                            Rectangle().fill(Theme.lineSoft).frame(height: 1)
                        }
                        .padding(.vertical, 2)

                        if session.providers.apple {
                            SignInWithAppleButton(.continue) { request in
                                let nonce = SocialAuth.randomNonce()
                                appleNonce = nonce
                                request.requestedScopes = [.fullName, .email]
                                request.nonce = SocialAuth.sha256Hex(nonce)
                            } onCompletion: { result in
                                handleAppleResult(result)
                            }
                            .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                            .frame(height: 44)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            .disabled(busy)
                            .opacity(busy ? 0.55 : 1)
                        }

                        if session.providers.google {
                            Button {
                                startGoogleSignIn()
                            } label: {
                                Text("Continue with Google")
                                    .font(Theme.sans(15, weight: .medium))
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 44)
                                    .foregroundStyle(Theme.ink)
                                    .background(Theme.wash)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                                            .stroke(Theme.line, lineWidth: 1)
                                    )
                                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .disabled(busy)
                            .opacity(busy ? 0.55 : 1)
                        }
                    }

                    Button(creatingAccount ? "Already have an account? Sign in" : "Need an account? Create one") {
                        creatingAccount.toggle()
                        confirmation = ""
                        session.lastError = nil
                    }
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity)
                }
                .smplCard()

                HStack(spacing: 16) {
                    if let privacyURL = AppConfig.legalURL(path: "/privacy") {
                        Link("Privacy Policy", destination: privacyURL)
                    }
                    if let termsURL = AppConfig.legalURL(path: "/terms") {
                        Link("Terms of Service", destination: termsURL)
                    }
                }
                .font(Theme.sans(12))
                .foregroundStyle(Theme.muted)
            }
            .padding(20)
        }
        .paperBackground()
        .task {
            await session.loadProviders()
        }
    }

    private func submit() {
        busy = true
        Task {
            if creatingAccount {
                _ = await session.register(email: email, password: password, name: name)
            } else {
                _ = await session.signIn(email: email, password: password)
            }
            busy = false
        }
    }

    private func startGoogleSignIn() {
        guard let url = session.prepareGoogleSignInURL() else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let callbackURL = try await GoogleAuthPresenter.shared.authenticate(url: url)
                _ = await session.finishGoogleSignIn(callbackURL: callbackURL)
            } catch {
                if !SocialAuth.isCanceled(error) {
                    session.lastError = error.localizedDescription
                }
            }
        }
    }

    private func handleAppleResult(_ result: Result<ASAuthorization, Error>) {
        switch result {
        case .success(let auth):
            guard let credential = auth.credential as? ASAuthorizationAppleIDCredential,
                  let tokenData = credential.identityToken,
                  let token = String(data: tokenData, encoding: .utf8),
                  let nonce = appleNonce else {
                session.lastError = "Apple did not return an identity token."
                return
            }
            let formatter = PersonNameComponentsFormatter()
            let fullName = credential.fullName.map { formatter.string(from: $0).trimmed }
            busy = true
            Task {
                _ = await session.signInWithApple(identityToken: token, nonce: nonce, name: fullName)
                busy = false
            }
        case .failure(let error):
            if !SocialAuth.isCanceled(error) {
                session.lastError = error.localizedDescription
            }
        }
    }
}

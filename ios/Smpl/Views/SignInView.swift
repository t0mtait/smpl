import SwiftUI
import UIKit

struct SignInView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    @State private var creatingAccount = false
    @State private var busy = false
    @State private var showServer = AppConfig.server != AppConfig.defaultServer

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

                    if showServer {
                        SmplField(title: "Server", text: $session.serverURLString, keyboard: .URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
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

                    SmplPrimaryButton(
                        title: creatingAccount ? "Create account" : "Sign in",
                        busy: busy,
                        disabled: email.isEmpty || password.isEmpty,
                        action: submit
                    )

                    Button(creatingAccount ? "Already have an account? Sign in" : "Need an account? Create one") {
                        creatingAccount.toggle()
                        session.lastError = nil
                    }
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity)
                }
                .smplCard()

                if !showServer {
                    Button("I host smpl. myself") { showServer = true }
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.muted)
                }
            }
            .padding(20)
        }
        .paperBackground()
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
}

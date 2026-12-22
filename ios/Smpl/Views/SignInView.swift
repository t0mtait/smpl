import SwiftUI
import UIKit

struct SignInView: View {
    @EnvironmentObject private var session: SessionStore
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    @State private var creatingAccount = false
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                VStack(spacing: 12) {
                    BrandMark()
                    Text(creatingAccount ? "Create your account" : "Welcome back")
                        .font(.system(size: 32, weight: .semibold, design: .serif))
                        .foregroundStyle(Theme.ink)
                    Text(creatingAccount
                         ? "Your wishlist, inventory, and Purgatory belong to you alone."
                         : "Sign in to pick up where you left off.")
                        .font(.subheadline)
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                }
                .padding(.top, 36)

                VStack(alignment: .leading, spacing: 14) {
                    if let error = session.lastError {
                        ErrorBanner(message: error)
                    }

                    field("Server", text: $session.serverURLString, keyboard: .URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    if creatingAccount {
                        field("Name", text: $name, keyboard: .default)
                    }

                    field("Email", text: $email, keyboard: .emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textContentType(.username)

                    SecureField("Password", text: $password)
                        .textContentType(creatingAccount ? .newPassword : .password)
                        .padding(12)
                        .background(Theme.paper)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                    Button(action: submit) {
                        HStack {
                            if busy { ProgressView().tint(Theme.brandFg) }
                            Text(creatingAccount ? "Create account" : "Sign in")
                                .fontWeight(.semibold)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .foregroundStyle(Theme.brandFg)
                        .background(Theme.brand)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .disabled(busy || email.isEmpty || password.isEmpty)
                    .opacity(busy || email.isEmpty || password.isEmpty ? 0.6 : 1)

                    Button(creatingAccount ? "Already have an account? Sign in" : "Need an account? Create one") {
                        creatingAccount.toggle()
                        session.lastError = nil
                    }
                    .font(.footnote)
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity)
                }
                .smplCard()
            }
            .padding(20)
        }
        .paperBackground()
    }

    private func field(_ title: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption.weight(.medium))
                .foregroundStyle(Theme.muted)
            TextField(title, text: text)
                .keyboardType(keyboard)
                .padding(12)
                .background(Theme.paper)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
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
}

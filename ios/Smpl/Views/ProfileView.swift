import SwiftUI

struct ProfileView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var appearance: AppearanceStore

    @State private var stats: ProfileStats?
    @State private var money: MoneyStats?
    @State private var avoided: AvoidedTotals?
    @State private var name = ""
    @State private var email = ""
    @State private var currency = "USD"
    @State private var reminders = true
    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var error: String?
    @State private var message: String?
    @State private var loading = true
    @State private var saving = false

    var body: some View {
        NavigationStack {
            List {
                if let error {
                    Section {
                        ErrorBanner(message: error)
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets())
                    }
                }
                if let message {
                    Section {
                        Text(message)
                            .font(.footnote)
                            .foregroundStyle(Theme.accent)
                            .listRowBackground(Theme.accentSoft)
                    }
                }

                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(session.user?.name.isEmpty == false ? session.user!.name : "Your account")
                            .font(.system(.title3, design: .serif))
                            .foregroundStyle(Theme.ink)
                        Text(session.user?.email ?? "")
                            .font(.subheadline)
                            .foregroundStyle(Theme.muted)
                    }
                    .padding(.vertical, 4)
                    .listRowBackground(Theme.card)
                }

                Section("Stats") {
                    statRow("Owned", "\(stats?.ownedCount ?? 0)")
                    statRow("Wishlist", "\(stats?.wishlistCount ?? 0)")
                    statRow("Purgatory", "\(stats?.purgatoryCount ?? 0)")
                    statRow("Offloaded", "\(stats?.offloadedCount ?? 0)")
                    statRow("Value owned", Formatters.money(money?.totalValueOwned, currency: session.currency))
                    statRow("Recorded spend", Formatters.money(money?.totalSpent, currency: session.currency))
                    statRow("Money not spent", Formatters.money(avoided?.total, currency: session.currency))
                    statRow("Lifetime sales", Formatters.money(money?.lifetimeSalesEarnings, currency: session.currency))
                    statRow("Never used", "\(money?.neverUsed ?? 0)")
                    statRow("Idle over 90 days", "\(money?.idleOver90Days ?? 0)")
                }
                .listRowBackground(Theme.card)

                Section("Profile") {
                    TextField("Name", text: $name)
                    TextField("Email", text: $email)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                        .autocorrectionDisabled()
                    Picker("Currency", selection: $currency) {
                        ForEach(Self.currencies, id: \.self) { code in
                            Text(code).tag(code)
                        }
                    }
                    Toggle("Email me when a cooldown ends", isOn: $reminders)
                    Button(saving ? "Saving…" : "Save profile") {
                        Task { await saveProfile() }
                    }
                    .disabled(saving)
                }
                .listRowBackground(Theme.card)

                Section("Appearance") {
                    Picker("Theme", selection: $appearance.preference) {
                        ForEach(AppearancePreference.allCases) { option in
                            Text(option.label).tag(option)
                        }
                    }
                    .pickerStyle(.segmented)
                    Text("Dark mode uses the same warm paper palette as the web app.")
                        .font(.footnote)
                        .foregroundStyle(Theme.muted)
                }
                .listRowBackground(Theme.card)

                Section("Password") {
                    if session.user?.hasPassword == true {
                        SecureField("Current password", text: $currentPassword)
                    }
                    SecureField("New password", text: $newPassword)
                    Button("Update password") {
                        Task { await savePassword() }
                    }
                    .disabled(saving || newPassword.isEmpty)
                }
                .listRowBackground(Theme.card)

                Section {
                    Button("Sign out", role: .destructive) {
                        Task { await session.signOut() }
                    }
                }
                .listRowBackground(Theme.card)
            }
            .scrollContentBackground(.hidden)
            .paperBackground()
            .navigationTitle("Profile")
            .refreshable { await load() }
            .task { await load() }
            .overlay {
                if loading && stats == nil {
                    ProgressView().tint(Theme.accent)
                }
            }
        }
    }

    private func statRow(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title).foregroundStyle(Theme.muted)
            Spacer()
            Text(value)
                .foregroundStyle(Theme.ink)
                .monospacedDigit()
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let profile = try await session.api.profile()
            session.replaceUser(profile.user)
            stats = profile.stats
            money = try await session.api.stats()
            avoided = try await session.api.wishlist().avoided
            name = profile.user.name
            email = profile.user.email
            currency = profile.user.currency
            reminders = profile.user.emailReminders
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func saveProfile() async {
        saving = true
        defer { saving = false }
        message = nil
        do {
            let needsPassword = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                != (session.user?.email.lowercased() ?? "")
            let updated = try await session.api.updateProfile(
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                email: email.trimmingCharacters(in: .whitespacesAndNewlines),
                currency: currency,
                emailReminders: reminders,
                currentPassword: needsPassword ? currentPassword : nil
            )
            session.replaceUser(updated)
            message = "Profile saved."
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func savePassword() async {
        saving = true
        defer { saving = false }
        message = nil
        do {
            let updated = try await session.api.updateProfile(
                currentPassword: currentPassword,
                newPassword: newPassword
            )
            session.replaceUser(updated)
            currentPassword = ""
            newPassword = ""
            message = "Password updated."
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private static let currencies = [
        "USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CNY", "INR", "CHF", "NZD",
        "SGD", "HKD", "SEK", "NOK", "DKK", "BRL", "MXN",
    ]
}

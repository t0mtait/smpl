import SwiftUI
import UIKit

struct ProfileView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var appearance: AppearanceStore
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var router: AppRouter
    @Environment(\.openURL) private var openURL

    @State private var stats: ProfileStats?
    @State private var money: MoneyStats?
    @State private var reminders = Notifications.enabled
    @State private var remindersDenied = false
    @State private var name = ""
    @State private var email = ""
    @State private var currency = "USD"
    @State private var emailPassword = ""
    @State private var showEmailPasswordSheet = false
    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var showDeleteSheet = false
    @State private var deleteConfirmation = ""
    @State private var deletePassword = ""
    @State private var deleteError: String?
    @State private var deleting = false
    @State private var error: String?
    @State private var message: String?
    @State private var loading = true
    @State private var saving = false
    @State private var filled = false

    private var needsEmailPassword: Bool {
        ProfileRules.needsPasswordForEmailChange(
            currentEmail: session.user?.email ?? "",
            newEmail: email,
            hasPassword: session.user?.hasPassword ?? true
        )
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let error {
                        ErrorBanner(message: error)
                    }
                    if let message {
                        Text(message)
                            .font(Theme.sans(13))
                            .foregroundStyle(Theme.accent)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(Theme.accentSoft)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    HStack(spacing: 14) {
                        BrandMark(size: 48)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(session.user?.name.isEmpty == false ? session.user!.name : "Your account")
                                .font(Theme.display(24))
                                .foregroundStyle(Theme.ink)
                            Text(session.user?.email ?? "")
                                .font(Theme.sans(13))
                                .foregroundStyle(Theme.muted)
                        }
                        Spacer()
                    }
                    .smplCard()

                    VStack(alignment: .leading, spacing: 0) {
                        sectionTitle("Stats")
                        statRow("Owned", count(stats?.ownedCount))
                        statRow("Wishlist", count(stats?.wishlistCount))
                        statRow("Purgatory", count(stats?.purgatoryCount))
                        statRow("Offloaded", count(stats?.offloadedCount))
                        statRow("Value owned", Formatters.money(money?.totalValueOwned, currency: session.currency))
                        statRow("Recorded spend", Formatters.money(money?.totalSpent, currency: session.currency))
                        statRow("Money not spent", Formatters.money(library.hasLoaded ? library.avoided.total : nil, currency: session.currency))
                        statRow("Lifetime sales", Formatters.money(money?.lifetimeSalesEarnings, currency: session.currency))
                        statRow("Never used", count(money?.neverUsed))
                        statRow("Idle over 90 days", count(money?.idleOver90Days))
                    }
                    .smplCard()

                    NavigationLink {
                        OffloadedView()
                    } label: {
                        HStack {
                            Text("Offloaded items")
                                .font(Theme.sans(15, weight: .medium))
                                .foregroundStyle(Theme.ink)
                            Spacer()
                            SmplIcon(name: "IconChevronRight", size: 14)
                                .foregroundStyle(Theme.muted)
                        }
                        .contentShape(Rectangle())
                        .smplCard()
                    }
                    .buttonStyle(.plain)

                    VStack(alignment: .leading, spacing: 8) {
                        sectionTitle("Notifications")
                        Toggle("Tell me when a wait ends", isOn: $reminders)
                            .font(Theme.sans(15))
                            .foregroundStyle(Theme.ink)
                            .tint(Theme.accent)
                        if reminders && remindersDenied {
                            Button("Notifications are off for smpl. Open Settings") {
                                if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                            }
                            .font(Theme.sans(12))
                            .foregroundStyle(Theme.clay)
                        }
                    }
                    .smplCard()

                    VStack(alignment: .leading, spacing: 12) {
                        sectionTitle("Profile")
                        SmplField(title: "Name", text: $name)
                        SmplField(title: "Email", text: $email, keyboard: .emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        if needsEmailPassword {
                            SmplField(title: "Current password", text: $emailPassword, secure: true)
                                .textContentType(.password)
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            Text("CURRENCY")
                                .font(Theme.sans(11, weight: .semibold))
                                .tracking(1.2)
                                .foregroundStyle(Theme.muted)
                            Picker("Currency", selection: $currency) {
                                ForEach(Self.currencies, id: \.self) { code in
                                    Text(code).tag(code)
                                }
                            }
                            .pickerStyle(.menu)
                            .tint(Theme.ink)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 6)
                            .background(Theme.wash)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        }
                        SmplPrimaryButton(
                            title: saving ? "Saving…" : "Save profile",
                            busy: saving,
                            action: { Task { await saveProfile() } }
                        )
                    }
                    .smplCard()

                    VStack(alignment: .leading, spacing: 12) {
                        sectionTitle("Appearance")
                        HStack(spacing: 8) {
                            ForEach(AppearancePreference.allCases) { option in
                                Button {
                                    appearance.preference = option
                                } label: {
                                    Text(option.label)
                                        .font(Theme.sans(13, weight: .medium))
                                        .foregroundStyle(appearance.preference == option ? Theme.brandFg : Theme.inkSoft)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 8)
                                        .background(appearance.preference == option ? Theme.brand : Theme.wash)
                                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        Text("Dark mode uses the same warm paper palette as the web app.")
                            .font(Theme.sans(12))
                            .foregroundStyle(Theme.muted)
                    }
                    .smplCard()

                    VStack(alignment: .leading, spacing: 12) {
                        sectionTitle("Password")
                        if session.user?.hasPassword == true {
                            SmplField(title: "Current password", text: $currentPassword, secure: true)
                        }
                        SmplField(title: "New password", text: $newPassword, secure: true)
                        Button {
                            Task { await savePassword() }
                        } label: {
                            Text("Update password")
                                .font(Theme.sans(14, weight: .medium))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 10)
                                .foregroundStyle(Theme.inkSoft)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                        .stroke(Theme.line, lineWidth: 1)
                                )
                        }
                        .buttonStyle(.plain)
                        .disabled(saving || newPassword.isEmpty)
                        .opacity(saving || newPassword.isEmpty ? 0.5 : 1)
                    }
                    .smplCard()

                    Button {
                        Task { await session.signOut() }
                    } label: {
                        Text("Sign out")
                            .font(Theme.sans(15, weight: .medium))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .foregroundStyle(Theme.inkSoft)
                            .background(Theme.card)
                            .overlay(
                                RoundedRectangle(cornerRadius: 8, style: .continuous)
                                    .stroke(Theme.line, lineWidth: 1)
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(.plain)

                    Button {
                        deleteConfirmation = ""
                        deletePassword = ""
                        deleteError = nil
                        showDeleteSheet = true
                    } label: {
                        Text("Delete account")
                            .font(Theme.sans(15, weight: .medium))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .foregroundStyle(Theme.danger)
                            .background(Theme.dangerSoft)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(.plain)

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
                    .frame(maxWidth: .infinity)
                    .padding(.top, 4)
                }
                .padding(16)
                .padding(.bottom, 28)
            }
            .smplScreen()
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Profile")
                        .font(Theme.display(20))
                        .foregroundStyle(Theme.ink)
                }
            }
            .safeAreaPadding(.bottom, 72)
            .refreshable { await load() }
            .sheet(isPresented: $showEmailPasswordSheet) { emailPasswordSheet }
            .sheet(isPresented: $showDeleteSheet) { deleteAccountSheet }
            // The stats follow every change, but only load while this tab is shown.
            .task(id: "\(router.tab == .profile) \(library.revision)") {
                guard router.tab == .profile else { return }
                remindersDenied = await Notifications.isDenied()
                await load()
            }
            .onChange(of: reminders) { _, on in
                Notifications.enabled = on
                Task {
                    if on { await Notifications.askIfNeeded() }
                    remindersDenied = await Notifications.isDenied()
                    library.remindersChanged()
                }
            }
            .overlay {
                if loading && stats == nil {
                    ProgressView().tint(Theme.accent)
                }
            }
        }
    }

    private func sectionTitle(_ title: String) -> some View {
        Text(title.uppercased())
            .font(Theme.sans(11, weight: .semibold))
            .tracking(1.4)
            .foregroundStyle(Theme.muted)
            .padding(.bottom, 8)
    }

    private func count(_ value: Int?) -> String {
        value.map(String.init) ?? "—"
    }

    private func statRow(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title)
                .font(Theme.sans(13))
                .foregroundStyle(Theme.muted)
            Spacer()
            Text(value)
                .font(Theme.sans(13, weight: .medium))
                .foregroundStyle(Theme.ink)
                .monospacedDigit()
        }
        .padding(.vertical, 7)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let profile = try await session.api.profile()
            session.replaceUser(profile.user)
            stats = profile.stats
            money = try await session.api.stats()
            // Only the first load fills the form, so typing is never lost.
            if !filled {
                name = profile.user.name
                email = profile.user.email
                currency = profile.user.currency
                filled = true
            }
            error = nil
        } catch APIClientError.notSignedIn {
            session.handleUnauthorized()
        } catch {
            if APIClientError.isCancellation(error) { return }
            self.error = error.localizedDescription
        }
    }

    private func saveProfile() async {
        if needsEmailPassword && emailPassword.isEmpty {
            error = nil
            showEmailPasswordSheet = true
            return
        }
        saving = true
        defer { saving = false }
        message = nil
        do {
            let updated = try await session.api.updateProfile(
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                email: email.trimmingCharacters(in: .whitespacesAndNewlines),
                currency: currency,
                currentPassword: needsEmailPassword ? emailPassword : nil
            )
            session.replaceUser(updated)
            emailPassword = ""
            showEmailPasswordSheet = false
            message = "Profile saved."
            error = nil
        } catch APIClientError.notSignedIn {
            showEmailPasswordSheet = false
            session.handleUnauthorized()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private var emailPasswordSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("Enter your current password to change your email address.")
                        .font(Theme.sans(14))
                        .foregroundStyle(Theme.inkSoft)
                    if let error {
                        ErrorBanner(message: error)
                    }
                    SmplField(title: "Current password", text: $emailPassword, secure: true)
                        .textContentType(.password)
                    SmplPrimaryButton(
                        title: saving ? "Saving…" : "Confirm email change",
                        busy: saving,
                        disabled: emailPassword.isEmpty,
                        action: { Task { await saveProfile() } }
                    )
                }
                .padding(20)
            }
            .smplScreen()
            .navigationTitle("Confirm password")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        emailPassword = ""
                        showEmailPasswordSheet = false
                    }
                        .font(Theme.sans(14))
                }
            }
        }
        .presentationDetents([.medium])
    }

    private var canConfirmDelete: Bool {
        let confirmed = deleteConfirmation.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "delete my account"
        let passwordOK = session.user?.hasPassword != true || !deletePassword.isEmpty
        return confirmed && passwordOK && !deleting
    }

    private var deleteAccountSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("This permanently deletes your account, inventory, wishlist, photos, and history. This cannot be undone.")
                        .font(Theme.sans(14))
                        .foregroundStyle(Theme.danger)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(Theme.dangerSoft)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                    if let deleteError {
                        ErrorBanner(message: deleteError)
                    }

                    SmplField(title: "Type \"delete my account\" to confirm", text: $deleteConfirmation)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    if session.user?.hasPassword == true {
                        SmplField(title: "Current password", text: $deletePassword, secure: true)
                            .textContentType(.password)
                    }

                    Button {
                        Task { await confirmDeleteAccount() }
                    } label: {
                        HStack(spacing: 8) {
                            if deleting { ProgressView().tint(.white) }
                            Text(deleting ? "Deleting…" : "Permanently delete account")
                                .font(Theme.sans(15, weight: .medium))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .foregroundStyle(.white)
                        .background(Theme.danger)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(!canConfirmDelete)
                    .opacity(canConfirmDelete ? 1 : 0.5)
                }
                .padding(20)
            }
            .smplScreen()
            .navigationTitle("Delete account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showDeleteSheet = false }
                        .font(Theme.sans(14))
                        .disabled(deleting)
                }
            }
        }
        .interactiveDismissDisabled(deleting)
    }

    private func confirmDeleteAccount() async {
        deleting = true
        deleteError = nil
        defer { deleting = false }
        do {
            try await session.deleteAccount(
                confirmation: deleteConfirmation,
                password: session.user?.hasPassword == true ? deletePassword : nil
            )
            showDeleteSheet = false
        } catch APIClientError.notSignedIn {
            showDeleteSheet = false
            session.handleUnauthorized()
        } catch {
            deleteError = error.localizedDescription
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

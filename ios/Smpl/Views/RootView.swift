import SwiftUI

struct RootView: View {
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        Group {
            switch session.phase {
            case .restoring:
                VStack(spacing: 16) {
                    BrandMark()
                    ProgressView()
                        .tint(Theme.accent)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .paperBackground()
            case .unreachable(let message):
                VStack(spacing: 16) {
                    BrandMark()
                    EmptyState(title: "You are offline", message: message)
                        .padding(.vertical, -32)
                    SmplPrimaryButton(title: "Try again") {
                        Task { await session.restore() }
                    }
                    .frame(maxWidth: 220)
                }
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .paperBackground()
            case .signedOut:
                SignInView()
            case .signedIn:
                MainTabView(session: session)
            }
        }
        .task { await session.restore() }
        .onOpenURL { router.open($0) }
    }
}

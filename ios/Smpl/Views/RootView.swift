import SwiftUI

struct RootView: View {
    @EnvironmentObject private var session: SessionStore

    var body: some View {
        Group {
            if session.isRestoring {
                VStack(spacing: 16) {
                    BrandMark()
                    ProgressView()
                        .tint(Theme.accent)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .paperBackground()
            } else if session.isSignedIn {
                MainTabView()
            } else {
                SignInView()
            }
        }
        .task {
            await session.restore()
        }
    }
}

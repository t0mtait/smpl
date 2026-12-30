import SwiftUI

/// Three pages on what the app is for. Shown after signing up, and from Profile.
struct IntroductionView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var page = 0

    private var isLast: Bool { page == Introduction.pages.count - 1 }

    var body: some View {
        VStack(spacing: 20) {
            TabView(selection: $page) {
                ForEach(Array(Introduction.pages.enumerated()), id: \.offset) { index, content in
                    VStack(spacing: 16) {
                        SmplIcon(name: content.icon, size: 34)
                            .foregroundStyle(Theme.brandFg)
                            .frame(width: 72, height: 72)
                            .background(Theme.brand, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .accessibilityHidden(true)
                        Text(content.title)
                            .font(Theme.display(28))
                            .foregroundStyle(Theme.ink)
                        Text(content.body)
                            .font(Theme.sans(16))
                            .foregroundStyle(Theme.inkSoft)
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.horizontal, 8)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            HStack(spacing: 8) {
                ForEach(Introduction.pages.indices, id: \.self) { index in
                    Circle()
                        .fill(index == page ? Theme.ink : Color.clear)
                        .overlay(Circle().strokeBorder(index == page ? Theme.ink : Theme.lineStrong, lineWidth: 1))
                        .frame(width: 8, height: 8)
                }
            }
            .accessibilityElement()
            .accessibilityLabel("Page \(page + 1) of \(Introduction.pages.count)")

            VStack(spacing: 4) {
                SmplPrimaryButton(title: isLast ? "Get started" : "Next") {
                    if isLast { dismiss() } else { withAnimation { page += 1 } }
                }
                Button("Skip") { dismiss() }
                    .font(Theme.sans(15, weight: .medium))
                    .foregroundStyle(Theme.ink)
                    .frame(minHeight: 44)
                    .opacity(isLast ? 0 : 1)
                    .disabled(isLast)
                    .accessibilityHidden(isLast)
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 28)
        .padding(.bottom, 8)
        .paperBackground()
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

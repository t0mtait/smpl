import SwiftUI
import UIKit

struct BrandMark: View {
    var size: CGFloat = 48

    var body: some View {
        Text("S")
            .font(.system(size: size * 0.5, weight: .semibold, design: .serif))
            .foregroundStyle(Theme.brandFg)
            .frame(width: size, height: size)
            .background(Theme.brand)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
    }
}

struct ProgressRing: View {
    let progress: Double
    let label: String
    var complete: Bool = false
    var completeColor: Color = Theme.accent
    var size: CGFloat = 44

    var body: some View {
        ZStack {
            Circle()
                .stroke(Theme.line, lineWidth: 3)
            Circle()
                .trim(from: 0, to: max(0.001, min(progress, 1)))
                .stroke(complete ? completeColor : Theme.accent.opacity(0.75), style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text(label)
                .font(.system(size: 11, weight: .semibold, design: .rounded))
                .foregroundStyle(complete ? completeColor : Theme.ink)
                .monospacedDigit()
        }
        .frame(width: size, height: size)
        .accessibilityLabel(label)
    }
}

struct CategoryChip: View {
    let category: String
    var subcategory: String = ""

    var body: some View {
        Text(label)
            .font(.caption.weight(.medium))
            .foregroundStyle(Theme.inkSoft)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(Theme.wash)
            .clipShape(Capsule())
    }

    private var label: String {
        let cat = Formatters.category(category)
        let sub = subcategory.trimmingCharacters(in: .whitespacesAndNewlines)
        return sub.isEmpty ? cat : "\(cat) · \(sub)"
    }
}

struct EmptyState: View {
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: 8) {
            Text(title)
                .font(.system(.title3, design: .serif))
                .foregroundStyle(Theme.ink)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 48)
        .padding(.horizontal, 24)
    }
}

struct ErrorBanner: View {
    let message: String

    var body: some View {
        Text(message)
            .font(.footnote)
            .foregroundStyle(Theme.danger)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(Theme.dangerSoft)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

struct CardBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(14)
            .background(Theme.card)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
    }
}

extension View {
    func smplCard() -> some View {
        modifier(CardBackground())
    }
}

struct MoneyText: View {
    let value: Double?
    let currency: String

    var body: some View {
        Text(Formatters.money(value, currency: currency))
            .font(.subheadline.weight(.medium))
            .foregroundStyle(value == nil ? Theme.muted : Theme.ink)
            .monospacedDigit()
    }
}

struct ItemPhotoView: View {
    let photoPath: String?
    @EnvironmentObject private var session: SessionStore
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(Theme.wash)
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                Image(systemName: "cube")
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(width: 48, height: 48)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .task(id: photoPath) {
            await load()
        }
    }

    private func load() async {
        image = nil
        guard let photoPath, !photoPath.isEmpty else { return }
        if let data = try? await session.api.photoData(path: photoPath) {
            image = UIImage(data: data)
        }
    }
}

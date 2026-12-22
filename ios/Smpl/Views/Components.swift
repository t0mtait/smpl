import SwiftUI
import UIKit

struct SmplIcon: View {
    let name: String
    var size: CGFloat = 20

    var body: some View {
        Image(name)
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
    }
}

struct BrandMark: View {
    var size: CGFloat = 48

    var body: some View {
        Image("LogoMark")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.23, style: .continuous))
            .accessibilityLabel("smpl.")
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
                .font(Theme.sans(11, weight: .semibold))
                .foregroundStyle(complete ? completeColor : Theme.ink)
                .monospacedDigit()
        }
        .frame(width: size, height: size)
        .accessibilityLabel(label)
    }
}

struct TagShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let tip: CGFloat = 7
        path.move(to: CGPoint(x: tip, y: 0))
        path.addLine(to: CGPoint(x: rect.maxX, y: 0))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.addLine(to: CGPoint(x: tip, y: rect.maxY))
        path.addLine(to: CGPoint(x: 0, y: rect.midY))
        path.closeSubpath()
        return path
    }
}

struct CategoryTag: View {
    let category: String
    var subcategory: String = ""

    var body: some View {
        let pair = ChipPalette.pair(for: category)
        let sub = subcategory.trimmingCharacters(in: .whitespacesAndNewlines)
        let subPair = ChipPalette.subcategoryPair(sub, category: category)
        HStack(spacing: 0) {
            tagHalf(Formatters.category(category), fg: pair.fg, bg: pair.bg, leading: true)
            if !sub.isEmpty {
                tagHalf(sub, fg: subPair.fg, bg: subPair.bg, leading: false)
            }
        }
        .clipShape(TagShape())
        .accessibilityLabel(sub.isEmpty ? Formatters.category(category) : "\(Formatters.category(category)), \(sub)")
    }

    private func tagHalf(_ text: String, fg: Color, bg: Color, leading: Bool) -> some View {
        HStack(spacing: 5) {
            if leading {
                Circle()
                    .stroke(fg.opacity(0.75), lineWidth: 1)
                    .frame(width: 4, height: 4)
            }
            Text(text)
                .font(Theme.sans(11, weight: .semibold))
                .foregroundStyle(fg)
        }
        .padding(.leading, leading ? 11 : 6)
        .padding(.trailing, 8)
        .frame(height: 22)
        .background(bg)
    }
}

struct CategoryChip: View {
    let category: String
    var subcategory: String = ""

    var body: some View {
        CategoryTag(category: category, subcategory: subcategory)
    }
}

struct EmptyState: View {
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: 8) {
            Text(title)
                .font(Theme.display(22))
                .foregroundStyle(Theme.ink)
            Text(message)
                .font(Theme.sans(14))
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
            .font(Theme.sans(13))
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
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
            .shadow(color: Theme.ink.opacity(0.04), radius: 2, y: 1)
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
            .font(Theme.sans(17, weight: .semibold))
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
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(Theme.wash)
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                SmplIcon(name: "IconBox", size: 16)
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(width: 36, height: 36)
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(Theme.lineSoft, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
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

struct SmplField: View {
    let title: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default
    var secure: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased())
                .font(Theme.sans(11, weight: .semibold))
                .tracking(1.2)
                .foregroundStyle(Theme.muted)
            Group {
                if secure {
                    SecureField(title, text: $text)
                } else {
                    TextField(title, text: $text)
                        .keyboardType(keyboard)
                }
            }
            .font(Theme.sans(15))
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(Theme.card)
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(Theme.line, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
    }
}

struct SmplPrimaryButton: View {
    let title: String
    var busy: Bool = false
    var disabled: Bool = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(Theme.brandFg) }
                Text(title)
                    .font(Theme.sans(15, weight: .medium))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .foregroundStyle(Theme.brandFg)
            .background(Theme.brand)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .disabled(disabled || busy)
        .opacity(disabled || busy ? 0.55 : 1)
        .buttonStyle(.plain)
    }
}

struct ScreenHeader: View {
    let title: String
    var subtitle: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(Theme.display(32))
                .foregroundStyle(Theme.ink)
            if let subtitle {
                Text(subtitle)
                    .font(Theme.sans(13))
                    .foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

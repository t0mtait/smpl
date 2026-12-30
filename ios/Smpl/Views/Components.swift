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
    @Environment(\.colorScheme) private var colorScheme
    var size: CGFloat = 48

    var body: some View {
        Image("LogoMark")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.23, style: .continuous))
            .overlay {
                // The mark is nearly black, so on dark paper it needs an edge.
                if colorScheme == .dark {
                    RoundedRectangle(cornerRadius: size * 0.23, style: .continuous)
                        .strokeBorder(Theme.lineStrong, lineWidth: 1)
                }
            }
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
                .stroke(complete ? completeColor : Theme.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round))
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
        .overlay(TagShape().stroke(pair.fg.opacity(0.45), lineWidth: 1))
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

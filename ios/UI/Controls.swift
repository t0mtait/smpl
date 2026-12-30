import SwiftUI
import UIKit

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

struct SmplField: View {
    let title: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default
    var secure: Bool = false
    var multiline: Bool = false

    /// The system's placeholder grey is too faint on a card.
    private var placeholder: Text { Text(title).foregroundStyle(Theme.muted) }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased())
                .font(Theme.sans(11, weight: .semibold))
                .tracking(1.2)
                .foregroundStyle(Theme.muted)
            Group {
                if secure {
                    SecureField(title, text: $text, prompt: placeholder)
                } else {
                    TextField(title, text: $text, prompt: placeholder, axis: multiline ? .vertical : .horizontal)
                        .lineLimit(multiline ? 2...6 : 1...1)
                        .keyboardType(keyboard)
                }
            }
            .font(Theme.sans(15))
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(Theme.card)
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(Theme.lineStrong, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
    }
}

/// Leaves the colours alone. `.plain` fades a disabled button until it is hard to read.
struct SmplButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct SmplPrimaryButton: View {
    let title: String
    var busy: Bool = false
    var disabled: Bool = false
    var destructive: Bool = false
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
            .foregroundStyle(disabled && !busy ? Theme.muted : Theme.brandFg)
            .background(disabled && !busy ? Theme.wash : destructive ? Theme.danger : Theme.brand)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .stroke(disabled && !busy ? Theme.lineStrong : Color.clear, lineWidth: 1)
            )
        }
        .disabled(disabled || busy)
        .buttonStyle(SmplButtonStyle())
    }
}

/// One of a row of choices. The ones not chosen keep an edge, so they read as buttons.
struct ChoiceBackground<S: InsettableShape>: ViewModifier {
    let selected: Bool
    let shape: S

    func body(content: Content) -> some View {
        content
            .foregroundStyle(selected ? Theme.brandFg : Theme.ink)
            .background(selected ? Theme.brand : Theme.card, in: shape)
            .overlay(shape.strokeBorder(selected ? Theme.brand : Theme.lineStrong, lineWidth: 1))
            .contentShape(shape)
    }
}

extension View {
    func choice<S: InsettableShape>(selected: Bool, in shape: S) -> some View {
        modifier(ChoiceBackground(selected: selected, shape: shape))
    }
}

/// A small button in a list row.
struct RowButton: View {
    let title: String
    let color: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(Theme.sans(12, weight: .semibold))
                .foregroundStyle(color)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .overlay(Capsule().strokeBorder(color, lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(SmplButtonStyle())
    }
}

/// A labelled menu that looks like `SmplField`.
struct SmplPicker<Value: Hashable>: View {
    let title: String
    @Binding var selection: Value
    let options: [Value]
    let label: (Value) -> String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title.uppercased())
                .font(Theme.sans(11, weight: .semibold))
                .tracking(1.2)
                .foregroundStyle(Theme.muted)
            Menu {
                Picker(title, selection: $selection) {
                    ForEach(options, id: \.self) { option in
                        Text(label(option)).tag(option)
                    }
                }
            } label: {
                HStack {
                    Text(label(selection))
                        .font(Theme.sans(15))
                        .foregroundStyle(Theme.ink)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(Theme.lineStrong, lineWidth: 1)
                )
            }
            .accessibilityLabel(title)
            .accessibilityValue(label(selection))
        }
    }
}

/// Category and subcategory from the account's own list.
struct CategoryFields: View {
    @Binding var category: String
    @Binding var subcategory: String
    let groups: [CategoryGroup]

    private var categories: [String] {
        let names = groups.map(\.category)
        return names.contains(category) ? names : [category] + names
    }

    private var subcategories: [String] {
        let names = groups.first { $0.category == category }?.subcategories ?? []
        return subcategory.isEmpty || names.contains(subcategory) ? names : [subcategory] + names
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            SmplPicker(
                title: "Category",
                selection: Binding(
                    get: { category },
                    set: { next in
                        if next != category { subcategory = "" }
                        category = next
                    }
                ),
                options: categories,
                label: Formatters.category
            )
            SmplPicker(
                title: "Subcategory",
                selection: $subcategory,
                options: [""] + subcategories,
                label: { $0.isEmpty ? "None" : $0 }
            )
        }
    }
}

/// The fields of a wish, used by the app and the share sheet.
struct WishlistFields: View {
    @Binding var draft: WishlistDraft
    let groups: [CategoryGroup]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SmplField(title: "What are you tempted to buy?", text: $draft.name)
            SmplField(title: "Price (leave blank if unknown)", text: $draft.price, keyboard: .decimalPad)
            CategoryFields(category: $draft.category, subcategory: $draft.subcategory, groups: groups)
            SmplField(title: "Store link", text: $draft.url, keyboard: .URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            SmplField(title: "Notes", text: $draft.notes, multiline: true)
            Stepper(value: $draft.cooldownDays, in: 1...Cooldown.maxDays) {
                Text("Wait \(draft.cooldownDays) \(draft.cooldownDays == 1 ? "day" : "days")")
                    .font(Theme.sans(15))
                    .foregroundStyle(Theme.ink)
            }
        }
    }
}

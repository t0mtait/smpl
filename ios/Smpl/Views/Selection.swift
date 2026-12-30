import SwiftUI

/// A list row that opens on a tap. Holding it selects it; from then on, a tap
/// selects or deselects, until nothing is selected.
struct SelectableRow<Content: View>: View {
    let id: Int
    @Binding var selection: Set<Int>
    let open: () -> Void
    @ViewBuilder let content: Content

    private var selecting: Bool { !selection.isEmpty }
    private var selected: Bool { selection.contains(id) }

    var body: some View {
        HStack(spacing: 0) {
            if selecting {
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(selected ? Theme.accent : Theme.muted)
                    .padding(.leading, 12)
            }
            content
        }
        .background(selected ? Theme.accentSoft : Color.clear)
        .contentShape(Rectangle())
        .onTapGesture { selecting ? toggle() : open() }
        .onLongPressGesture(minimumDuration: 0.4) { toggle() }
        .sensoryFeedback(.selection, trigger: selected)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction { selecting ? toggle() : open() }
        .accessibilityAction(named: selected ? "Deselect" : "Select") { toggle() }
    }

    private func toggle() {
        withAnimation(.easeInOut(duration: 0.15)) {
            if selected { selection.remove(id) } else { selection.insert(id) }
        }
    }
}

/// A solid action button, on a screen or in the bar shown while rows are selected.
struct SolidButton: View {
    let title: String
    let icon: String
    let color: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                SmplIcon(name: icon, size: 16)
                Text(title)
                    .font(Theme.sans(15, weight: .medium))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .padding(.horizontal, 8)
            .foregroundStyle(Theme.brandFg)
            .background(color)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(SmplButtonStyle())
    }
}

extension View {
    /// The bulk actions, above the tab bar. Put it on the NavigationStack or the screen.
    /// `visible` are the rows on screen: one that leaves the list is no longer selected.
    func selectionBar<Actions: View>(
        _ selection: Binding<Set<Int>>,
        visible: [Int],
        @ViewBuilder actions: () -> Actions
    ) -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) {
            if !selection.wrappedValue.isEmpty {
                HStack(spacing: 12) { actions() }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Theme.card)
                    .overlay(alignment: .top) {
                        Rectangle().fill(Theme.line).frame(height: 1)
                    }
            }
        }
        .onChange(of: visible) { _, ids in
            selection.wrappedValue.formIntersection(ids)
        }
    }
}

/// Cancel and Select all, in place of a screen's own buttons while rows are selected.
struct SelectionToolbar: ToolbarContent {
    @Binding var selection: Set<Int>
    let visible: [Int]

    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button("Cancel") { selection = [] }
                .font(Theme.sans(15, weight: .medium))
        }
        if selection.count < visible.count {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Select all") { selection = Set(visible) }
                    .font(Theme.sans(15, weight: .medium))
            }
        }
    }
}

/// The round button at the top left that opens Profile.
struct ProfileButton: ToolbarContent {
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            NavigationLink {
                ProfileView()
            } label: {
                SmplIcon(name: "IconPerson", size: 20)
                    .foregroundStyle(Theme.ink)
            }
            .accessibilityLabel("Profile")
        }
    }
}

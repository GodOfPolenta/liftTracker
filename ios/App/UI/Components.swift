// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// The side margin of every page.
let pageMargin: CGFloat = 20

private struct OnPanelKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// Inside a panel, panel-coloured controls take the page colour instead.
    var onPanel: Bool {
        get { self[OnPanelKey.self] }
        set { self[OnPanelKey.self] = newValue }
    }
}

/// Dims a button that is pressed or cannot be used.
struct PlainPressStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(isEnabled ? (configuration.isPressed ? 0.7 : 1) : 0.4)
    }
}

/// The next action of a page: as wide as the page, 56 high.
struct PrimaryButton: View {
    private let title: String
    private let action: () -> Void

    init(_ title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(AppFont.strong(17))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, minHeight: 56)
                .foregroundStyle(Palette.onAction)
                .background(Palette.action, in: RoundedRectangle(cornerRadius: 16))
                .contentShape(Rectangle())
        }
        .buttonStyle(PlainPressStyle())
    }
}

/// Any other button: panel colour, no border.
struct SecondaryButton: View {
    @Environment(\.onPanel) private var onPanel
    private let title: String
    private let wide: Bool
    private let danger: Bool
    private let action: () -> Void

    init(_ title: String, wide: Bool = true, danger: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.wide = wide
        self.danger = danger
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(AppFont.strong(16))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .frame(minWidth: 48, maxWidth: wide ? .infinity : nil, minHeight: 48)
                .foregroundStyle(danger ? Palette.danger : Palette.text)
                .background(onPanel ? Palette.background : Palette.panel, in: RoundedRectangle(cornerRadius: 14))
                .contentShape(Rectangle())
        }
        .buttonStyle(PlainPressStyle())
    }
}

/// A button that is only words.
struct TextAction: View {
    private let title: String
    private let danger: Bool
    private let action: () -> Void

    init(_ title: String, danger: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.danger = danger
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(AppFont.strong(16))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 12)
                .frame(minWidth: 48, minHeight: 48)
                .foregroundStyle(danger ? Palette.danger : Palette.text)
                .contentShape(Rectangle())
        }
        .buttonStyle(PlainPressStyle())
    }
}

/// A row as in the web settings: title, muted description and a chevron, without card.
struct SettingsRow<Trailing: View>: View {
    private let title: String
    private let description: String?
    private let action: (() -> Void)?
    private let trailing: Trailing?

    init(
        _ title: String, description: String? = nil, action: (() -> Void)? = nil,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.title = title
        self.description = description
        self.action = action
        self.trailing = trailing()
    }

    var body: some View {
        HStack(spacing: 14) {
            if let action {
                Button(action: action) { words }.buttonStyle(PlainPressStyle())
            } else {
                words
            }
            if let trailing {
                trailing
            } else {
                Image(systemName: "chevron.right")
                    .foregroundStyle(Palette.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, pageMargin)
        .padding(.vertical, 10)
        .frame(minHeight: 64)
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(AppFont.strong(16))
            if let description {
                Text(description)
                    .font(AppFont.text(14, relativeTo: .subheadline))
                    .foregroundStyle(Palette.muted)
            }
        }
        .multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
    }
}

extension SettingsRow where Trailing == EmptyView {
    /// With the chevron.
    init(_ title: String, description: String? = nil, action: @escaping () -> Void) {
        self.title = title
        self.description = description
        self.action = action
        trailing = nil
    }
}

/// Off has a muted thumb and edge: the line colour alone would not be seen.
struct AppSwitch: View {
    private let label: String
    @Binding private var isOn: Bool
    @Environment(\.isEnabled) private var isEnabled

    init(_ label: String, isOn: Binding<Bool>) {
        self.label = label
        _isOn = isOn
    }

    var body: some View {
        Button {
            isOn.toggle()
        } label: {
            Capsule()
                .fill(isOn ? Palette.action : Color.clear)
                .overlay(Capsule().strokeBorder(isOn ? Palette.action : Palette.muted, lineWidth: 2))
                .overlay(alignment: isOn ? .trailing : .leading) {
                    Circle()
                        .fill(isOn ? Palette.onAction : Palette.muted)
                        .frame(width: isOn ? 24 : 18, height: isOn ? 24 : 18)
                        .padding(.horizontal, isOn ? 4 : 7)
                }
                .frame(width: 52, height: 32)
                .frame(minWidth: 52, minHeight: 44)
                .opacity(isEnabled ? 1 : 0.4)
        }
        .buttonStyle(.plain)
        .accessibilityRepresentation { Toggle(label, isOn: $isOn) }
    }
}

/// A group of related things: panel colour, corners 20, no shadow or border.
struct Panel<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) { content }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 20))
            .environment(\.onPanel, true)
    }
}

/// Text that wraps as far as it needs to.
struct Paragraph: View {
    private let text: String
    private let color: Color
    private let small: Bool

    init(_ text: String, color: Color = Palette.text, small: Bool = false) {
        self.text = text
        self.color = color
        self.small = small
    }

    var body: some View {
        Text(text)
            .font(AppFont.text(small ? 14 : 16, relativeTo: small ? .subheadline : .body))
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

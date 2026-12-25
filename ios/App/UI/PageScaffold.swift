// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// A full-screen page: back arrow and title on the page background, the content scrolling below, and what
/// has to stay at the bottom. The content applies `pageMargin` itself.
struct PageScaffold<Content: View, Bottom: View>: View {
    @Environment(\.dismiss) private var dismiss
    private let title: String
    private let back: Bool
    private let content: Content
    private let bottom: Bottom

    init(_ title: String, back: Bool = true, @ViewBuilder content: () -> Content, @ViewBuilder bottom: () -> Bottom) {
        self.title = title
        self.back = back
        self.content = content()
        self.bottom = bottom()
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: 12) { content }
                    .padding(.vertical, 12)
                    .frame(maxWidth: 640)
                    .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            bottom
        }
        .background(Palette.background.ignoresSafeArea())
    }

    private var header: some View {
        HStack(spacing: 4) {
            if back {
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "arrow.left")
                        .font(.title3.weight(.semibold))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(PlainPressStyle())
                .accessibilityLabel(L("action_back"))
            }
            Text(title)
                .font(AppFont.title(back ? 24 : 30))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
        }
        .padding(.leading, back ? 6 : pageMargin)
        .padding(.trailing, 8)
        .frame(minHeight: 64)
    }
}

extension PageScaffold where Bottom == EmptyView {
    init(_ title: String, back: Bool = true, @ViewBuilder content: () -> Content) {
        self.init(title, back: back, content: content, bottom: { EmptyView() })
    }
}

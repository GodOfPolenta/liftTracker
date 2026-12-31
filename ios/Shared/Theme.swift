// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI
#if os(iOS)
import UIKit
#endif

/// The colours of docs/design.md. The watch is always the dark column on black.
enum Palette {
    #if os(watchOS)
    static let background = Color.black
    #else
    static let background = pair(0xFFFFFF, 0x121315)
    #endif
    static let panel = pair(0xEEF0F2, 0x212428)
    /// Ground of the exercise icons, light also on a dark screen.
    static let stage = pair(0xEEF0F2, 0xEEF0F2)
    static let line = pair(0xDFE2E6, 0x30343A)
    static let text = pair(0x15171A, 0xF3F4F5)
    static let muted = pair(0x5D636B, 0xA3A9B1)
    static let action = text
    static let onAction = pair(0xFFFFFF, 0x121315)
    static let accent = pair(0xE2321A, 0xF0432A)
    static let accentText = pair(0xC22A14, 0xFF7A60)
    static let ok = pair(0x177A4C, 0x4CC38A)
    static let warm = pair(0x8A5A00, 0xE0B341)
    static let danger = pair(0xB3261E, 0xFF8A80)

    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color {
        #if os(watchOS)
        return Color(rgb: dark)
        #else
        return Color(uiColor: UIColor { UIColor(Color(rgb: $0.userInterfaceStyle == .dark ? dark : light)) })
        #endif
    }
}

extension Color {
    fileprivate init(rgb: UInt32) {
        self.init(
            .sRGB,
            red: Double(rgb >> 16 & 0xFF) / 255,
            green: Double(rgb >> 8 & 0xFF) / 255,
            blue: Double(rgb & 0xFF) / 255
        )
    }
}

/// Barlow for text, Barlow Semi Condensed for titles and large numbers. They grow with the text size of the system.
enum AppFont {
    static func text(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom("Barlow-Regular", size: size, relativeTo: style)
    }

    static func strong(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom("Barlow-SemiBold", size: size, relativeTo: style)
    }

    /// Titles and numbers; digits have equal width.
    static func title(_ size: CGFloat, relativeTo style: Font.TextStyle = .title) -> Font {
        .custom("BarlowSemiCondensed-Bold", size: size, relativeTo: style).monospacedDigit()
    }
}

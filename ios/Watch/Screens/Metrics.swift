// SPDX-License-Identifier: AGPL-3.0-or-later
import SwiftUI

/// Sizes of the workout screen. It never scrolls, so they follow the screen and not the text size of the system.
struct Metrics {
    let size: CGSize
    /// Height of the band beside the system clock.
    let topBand: CGFloat

    init(size: CGSize, safeTop: CGFloat) {
        self.size = size
        topBand = min(max(safeTop, 26), 38)
    }

    /// 40 and 41 mm class heights.
    private var compact: Bool { size.height < 210 }

    var buttonHeight: CGFloat { compact ? 44 : 50 }
    var buttonBottom: CGFloat { compact ? 7 : 9 }
    var buttonSide: CGFloat { compact ? 12 : 14 }
    var side: CGFloat { 9 }
    var status: CGFloat { compact ? 15 : 17 }
    var group: CGFloat { compact ? 11 : 12 }
    var name: CGFloat { compact ? 17 : 20 }
    var label: CGFloat { compact ? 11 : 13 }
    var digits: CGFloat { compact ? 36 : 44 }
    var bigDigits: CGFloat { compact ? 56 : 68 }
    /// With a line under it.
    var cardioDigits: CGFloat { compact ? 48 : 60 }

    /// The rest: the largest icon, the time beside it, and the sizes of the line under them, the first that fits.
    var restIcon: CGFloat { compact ? 44 : 54 }
    var restDigits: CGFloat { compact ? 38 : 44 }
    var valueSizes: [CGFloat] { compact ? [19, 17, 15] : [22, 19, 16] }
    /// In the list of the exercises.
    var rowIcon: CGFloat { compact ? 28 : 32 }

    /// Corner radius of the screen, about; the system does not give it.
    var cornerRadius: CGFloat {
        switch size.width {
        case ..<170: 31
        case ..<180: 39
        case ..<186: 36
        case ..<200: 45
        default: 50
        }
    }

    static func text(_ size: CGFloat) -> Font { .custom("Barlow-SemiBold", fixedSize: size) }

    static func title(_ size: CGFloat) -> Font {
        .custom("BarlowSemiCondensed-Bold", fixedSize: size).monospacedDigit()
    }
}

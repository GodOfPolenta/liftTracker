// SPDX-License-Identifier: AGPL-3.0-or-later
import ImageIO
import LiftTrackerCore
import SwiftUI

/// The icons of the exercises, inside the app (`scripts/page.sh`).
@MainActor
enum ExerciseIcons {
    private static let cache: NSCache<NSString, CGImage> = {
        let cache = NSCache<NSString, CGImage>()
        cache.countLimit = 24
        return cache
    }()

    /// Nil without a name, or for one that the page knows and this app does not carry.
    static func file(_ name: String?) -> URL? {
        guard let name else { return nil }
        return Bundle.main.url(forResource: name, withExtension: "jpg", subdirectory: "exercise-icons")
    }

    static func cached(_ file: URL, pixels: Int) -> CGImage? {
        cache.object(forKey: key(file, pixels))
    }

    /// Read off the main thread, at the size it is drawn at.
    static func load(_ file: URL, pixels: Int) async -> CGImage? {
        if let image = cached(file, pixels: pixels) { return image }
        let image = await Task.detached { decode(file, pixels) }.value
        if let image { cache.setObject(image, forKey: key(file, pixels)) }
        return image
    }

    private static func key(_ file: URL, _ pixels: Int) -> NSString { "\(file.path)@\(pixels)" as NSString }

    nonisolated private static func decode(_ file: URL, _ pixels: Int) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: pixels,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }
}

/// On its light ground, square with round corners; what it shows is said by the name beside it.
struct ExerciseIcon: View {
    let file: URL
    let size: CGFloat

    @Environment(\.displayScale) private var scale
    @State private var image: CGImage?

    var body: some View {
        let pixels = Int((size * scale).rounded())
        ZStack {
            Palette.stage
            if let image = image ?? ExerciseIcons.cached(file, pixels: pixels) {
                Image(decorative: image, scale: scale).resizable()
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size / 4))
        .accessibilityHidden(true)
        .task(id: file) {
            image = nil
            image = await ExerciseIcons.load(file, pixels: pixels)
        }
    }
}

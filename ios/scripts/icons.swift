// SPDX-License-Identifier: AGPL-3.0-or-later
// swift icons.swift <from> <to> <side>: every WebP of a folder as a JPEG of that side, on the light ground the icons have
// in the app (`stage` in docs/design.md). watchOS does not read WebP, and a PNG of this size takes five times as much.
import CoreGraphics
import Foundation
import ImageIO

func fail(_ why: String) -> Never {
    FileHandle.standardError.write(Data("icons.swift: \(why)\n".utf8))
    exit(1)
}

let words = CommandLine.arguments
guard words.count == 4, let side = Int(words[3]) else { fail("expected <from> <to> <side>") }
let from = URL(fileURLWithPath: words[1]), to = URL(fileURLWithPath: words[2])
let files = try FileManager.default.contentsOfDirectory(at: from, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension == "webp" }
let square = CGRect(x: 0, y: 0, width: side, height: side)
for file in files {
    guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
          let space = CGColorSpace(name: CGColorSpace.sRGB),
          let canvas = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                                 bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { fail("cannot read \(file.lastPathComponent)") }
    canvas.setFillColor(red: 0xEE / 255, green: 0xF0 / 255, blue: 0xF2 / 255, alpha: 1)
    canvas.fill(square)
    canvas.interpolationQuality = .high
    canvas.draw(image, in: square)
    let made = to.appendingPathComponent(file.deletingPathExtension().lastPathComponent + ".jpg")
    guard let result = canvas.makeImage(),
          let target = CGImageDestinationCreateWithURL(made as CFURL, "public.jpeg" as CFString, 1, nil)
    else { fail("cannot make \(made.lastPathComponent)") }
    CGImageDestinationAddImage(target, result, [kCGImageDestinationLossyCompressionQuality: 0.7] as CFDictionary)
    guard CGImageDestinationFinalize(target) else { fail("cannot write \(made.lastPathComponent)") }
}

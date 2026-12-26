// swift-tools-version: 5.10
// SPDX-License-Identifier: AGPL-3.0-or-later
import PackageDescription

let package = Package(
    name: "LiftTrackerCore",
    platforms: [.iOS(.v17), .watchOS(.v10), .macOS(.v14)],
    products: [.library(name: "LiftTrackerCore", targets: ["LiftTrackerCore"])],
    targets: [
        .target(name: "LiftTrackerCore"),
        .testTarget(name: "LiftTrackerCoreTests", dependencies: ["LiftTrackerCore"]),
    ]
)

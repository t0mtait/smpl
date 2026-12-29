// swift-tools-version:5.9
import PackageDescription

// Builds only Core, which has no UIKit or SwiftUI, so its tests run on Linux.
// The app itself is built from Smpl.xcodeproj. See DEVELOPMENT.md.
let package = Package(
    name: "SmplCore",
    targets: [
        .target(name: "SmplCore", path: "Core"),
        .testTarget(name: "SmplCoreTests", dependencies: ["SmplCore"], path: "Tests"),
    ]
)

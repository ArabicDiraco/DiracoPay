// swift-tools-version: 5.8
import PackageDescription

let package = Package(
    name: "DiracoLiveChat",
    platforms: [
        .iOS(.v15),
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "DiracoLiveChat",
            targets: ["DiracoLiveChat"]
        )
    ],
    targets: [
        .target(
            name: "DiracoLiveChat",
            path: "Sources/DiracoLiveChat"
        ),
        .testTarget(
            name: "DiracoLiveChatTests",
            dependencies: ["DiracoLiveChat"],
            path: "Tests/DiracoLiveChatTests"
        )
    ]
)

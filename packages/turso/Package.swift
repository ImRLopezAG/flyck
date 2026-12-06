// swift-tools-version: 6.4
import PackageDescription

let package = Package(
  name: "FlyckTurso",
  platforms: [.iOS(.v16)],
  products: [.library(name: "FlyckTurso", targets: ["FlyckTurso"])],
  dependencies: [.package(path: "../nitro-core")],
  targets: [
    .binaryTarget(name: "TursoSyncKit", path: "vendor/libs/ios/turso-sync-sdk-kit.xcframework"),
    .target(
      name: "FlyckTurso",
      dependencies: [.product(name: "NitroModules", package: "nitro-core"), "TursoSyncKit"],
      path: ".",
      exclude: ["android", "src", "scripts", "vendor/libs", "nitrogen/generated/android", "nitrogen/generated/shared/javascript", "nitrogen/generated/shared/c++/include"],
      sources: ["cpp", "ios", "vendor/cpp", "nitrogen/generated/shared/c++", "nitrogen/generated/apple/FlyckTursoAutolinking.cpp", "nitrogen/generated/apple/c++"],
      publicHeadersPath: "nitrogen/generated/apple/c++/include",
      cxxSettings: [
        .headerSearchPath("cpp"), .headerSearchPath("vendor/cpp"),
        .headerSearchPath("vendor/libs/ios"), .headerSearchPath("nitrogen/generated/shared/c++/include"),
      ]
    ),
  ],
  cxxLanguageStandard: .cxx20
)

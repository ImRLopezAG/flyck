internal import AVFoundation
internal import Foundation
internal import ImageIO
internal import NitroModules
internal import PhotosUI
internal import UIKit
internal import UniformTypeIdentifiers

/// Receives the picker's result once and hands it to a continuation. Cancel arrives as an empty
/// result, and a swipe down arrives as a dismissal, which also counts as an empty result.
private final class PickerDelegate: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  private var finish: (([PHPickerResult]) -> Void)?
  init(finish: @escaping ([PHPickerResult]) -> Void) { self.finish = finish }

  private func complete(_ results: [PHPickerResult]) {
    let finish = self.finish
    self.finish = nil
    finish?(results)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    complete(results)
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    complete([])
  }
}

/// `PHPickerViewController`, which runs out of process and so needs no photo library permission.
final class HybridImagePicker: HybridImagePickerSpec {
  private var delegate: PickerDelegate?
  private static let concurrentLoads = 3

  func pick(options: NativePickOptions) throws -> any Promise<[PickedMedia]> {
    .async {
      let results = try await self.present(options)
      guard !results.isEmpty else { return [] }
      let folder = FileManager.default.temporaryDirectory.appendingPathComponent("flyck-picker", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      var items: [PickedMedia?] = Array(repeating: nil, count: results.count)
      // A few at a time: a large selection loaded at once copies and re-encodes every item
      // together, which can exhaust memory.
      try await withThrowingTaskGroup(of: (Int, PickedMedia?).self) { group in
        var pending = results.enumerated().makeIterator()
        func addNext() {
          guard let (index, result) = pending.next() else { return }
          group.addTask { (index, try await Self.load(result, quality: options.quality, into: folder)) }
        }
        for _ in 0..<Self.concurrentLoads { addNext() }
        for try await (index, item) in group {
          items[index] = item
          addNext()
        }
      }
      return items.compactMap { $0 }
    }
  }

  @MainActor
  private func present(_ options: NativePickOptions) async throws -> [PHPickerResult] {
    var configuration = PHPickerConfiguration()
    configuration.selectionLimit = max(1, Int(options.limit))
    switch options.media {
    case .images: configuration.filter = .images
    case .videos: configuration.filter = .videos
    case .all: configuration.filter = .any(of: [.images, .videos])
    }
    configuration.preferredAssetRepresentationMode = .current
    // With several items the picker numbers the choices, and the result follows the order tapped.
    if configuration.selectionLimit > 1 { configuration.selection = .ordered }
    // One picker at a time: a second would replace the open picker's delegate and its promise would never settle.
    guard delegate == nil else { throw RuntimeError("The picker is already open.") }
    guard let top = Self.topViewController() else { throw RuntimeError("There is no screen to show the picker on.") }
    return await withCheckedContinuation { continuation in
      let delegate = PickerDelegate { [weak self] results in
        self?.delegate = nil
        continuation.resume(returning: results)
      }
      self.delegate = delegate
      let picker = PHPickerViewController(configuration: configuration)
      picker.delegate = delegate
      picker.presentationController?.delegate = delegate
      top.present(picker, animated: true)
    }
  }

  @MainActor
  private static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    var top = scene?.windows.first { $0.isKeyWindow }?.rootViewController ?? scene?.windows.first?.rootViewController
    while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
    return top
  }

  private static func load(_ result: PHPickerResult, quality: Double, into folder: URL) async throws -> PickedMedia? {
    let provider = result.itemProvider
    let isVideo = provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier)
    let typeIdentifier =
      isVideo
      ? UTType.movie.identifier
      : (provider.registeredTypeIdentifiers.first { UTType($0)?.conforms(to: .image) == true } ?? UTType.image.identifier)
    let type = UTType(typeIdentifier)
    let copied: URL = try await withCheckedThrowingContinuation { continuation in
      provider.loadFileRepresentation(forTypeIdentifier: typeIdentifier) { url, error in
        guard let url else {
          continuation.resume(throwing: error ?? RuntimeError("The picked item could not be read."))
          return
        }
        // The file is deleted when this block returns, so it is copied before then.
        let name = UUID().uuidString + "." + (url.pathExtension.isEmpty ? (type?.preferredFilenameExtension ?? "dat") : url.pathExtension)
        let target = folder.appendingPathComponent(name)
        do {
          try FileManager.default.copyItem(at: url, to: target)
          continuation.resume(returning: target)
        } catch {
          continuation.resume(throwing: error)
        }
      }
    }
    if isVideo {
      var size = CGSize.zero
      let asset = AVURLAsset(url: copied)
      if let track = try? await asset.loadTracks(withMediaType: .video).first, let natural = try? await track.load(.naturalSize) {
        size = natural
      }
      return PickedMedia(
        uri: copied.absoluteString, type: .video, width: size.width, height: size.height,
        mimeType: type?.preferredMIMEType ?? "video/quicktime", fileName: copied.lastPathComponent)
    }
    var url = copied
    var mime = type?.preferredMIMEType ?? "image/jpeg"
    if quality < 1 {
      let jpeg = folder.appendingPathComponent(UUID().uuidString + ".jpg")
      if Self.reencode(copied, to: jpeg, quality: max(0, quality)) {
        try? FileManager.default.removeItem(at: copied)
        url = jpeg
        mime = "image/jpeg"
      }
    }
    var width = 0.0
    var height = 0.0
    if let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
    {
      width = (properties[kCGImagePropertyPixelWidth] as? Double) ?? 0
      height = (properties[kCGImagePropertyPixelHeight] as? Double) ?? 0
      // EXIF orientations 5 to 8 turn the picture on its side.
      if let orientation = properties[kCGImagePropertyOrientation] as? Int, orientation >= 5 { swap(&width, &height) }
    }
    return PickedMedia(
      uri: url.absoluteString, type: .image, width: width, height: height, mimeType: mime, fileName: url.lastPathComponent)
  }

  /// Re-encodes the image as JPEG with ImageIO, straight from the file to the file, keeping its
  /// metadata and orientation. Unlike a UIImage round trip, no UIKit bitmap of the whole picture
  /// is held alongside the encoded data.
  private static func reencode(_ source: URL, to target: URL, quality: Double) -> Bool {
    guard let input = CGImageSourceCreateWithURL(source as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
      let output = CGImageDestinationCreateWithURL(target as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
    else { return false }
    let options = [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary
    CGImageDestinationAddImageFromSource(output, input, 0, options)
    return CGImageDestinationFinalize(output)
  }
}

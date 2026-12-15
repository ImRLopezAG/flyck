internal import AVFoundation
internal import Foundation
internal import NitroModules
internal import UIKit
internal import VisionKit

@MainActor
final class DocumentScanner: NSObject, VNDocumentCameraViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  // VisionKit holds its delegate weakly. Keep one scanner alive across module instances.
  private static var active: DocumentScanner?
  private var completion: CheckedContinuation<VNDocumentCameraScan?, Error>?

  static func present() async throws -> VNDocumentCameraScan? {
    guard active == nil else { throw RuntimeError("busy: a document scan is already open.") }
    guard VNDocumentCameraViewController.isSupported, cameraDevice(.back) != nil else {
      throw RuntimeError("unavailable: document scanning is unsupported on this device.")
    }
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
      throw RuntimeError("permission: grant camera access before scanning.")
    }
    let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive && $0.keyWindow != nil }
    var top = scene?.keyWindow?.rootViewController
    while let next = top?.presentedViewController { top = next }
    guard let presenter = top, presenter.viewIfLoaded?.window != nil,
      !presenter.isBeingDismissed, !presenter.isBeingPresented, presenter.transitionCoordinator == nil
    else { throw RuntimeError("unavailable: no active screen for document scanning.") }

    return try await withCheckedThrowingContinuation { continuation in
      let delegate = DocumentScanner()
      active = delegate
      delegate.completion = continuation
      let controller = VNDocumentCameraViewController()
      controller.delegate = delegate
      controller.presentationController?.delegate = delegate
      presenter.present(controller, animated: true)
      if controller.presentingViewController == nil {
        delegate.finish(nil, .failure(RuntimeError("unavailable: could not present the scanner.")))
      }
    }
  }

  private func finish(_ controller: UIViewController?, _ result: Result<VNDocumentCameraScan?, Error>) {
    guard let completion else { return }
    self.completion = nil
    let settle = {
      DocumentScanner.active = nil
      completion.resume(with: result)
    }
    if let controller { controller.dismiss(animated: true, completion: settle) } else { settle() }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    finish(controller, .success(nil))
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    finish(nil, .success(nil))
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
    finish(controller, .failure(error))
  }

  func documentCameraViewController(
    _ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan
  ) {
    finish(controller, .success(scan))
  }
}

func saveDocument(_ scan: VNDocumentCameraScan) throws -> [String] {
  guard scan.pageCount > 0 else { throw RuntimeError("camera: missing document pages.") }
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  do {
    return try (0..<scan.pageCount).map { index in
      try autoreleasepool {
        guard let data = scan.imageOfPage(at: index).jpegData(compressionQuality: 0.95) else {
          throw RuntimeError("camera: could not encode document page.")
        }
        let file = folder.appendingPathComponent("\(index).jpg")
        try data.write(to: file, options: .atomic)
        return file.path
      }
    }
  } catch {
    try? FileManager.default.removeItem(at: folder)
    throw error
  }
}

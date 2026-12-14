internal import AVFoundation
internal import Foundation
internal import ImageIO
internal import NitroModules
internal import Vision

/// The device's wide-angle camera facing that way, or nil when there is none (as on the Simulator).
func cameraDevice(_ facing: CameraFacing) -> AVCaptureDevice? {
  AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: facing == .front ? .front : .back)
}

/// What the device has, and barcodes in still images with Vision.
final class HybridFlyckCamera: HybridFlyckCameraSpec {
  func isAvailable(facing: CameraFacing) throws -> Bool {
    cameraDevice(facing) != nil
  }

  func scanDocument() throws -> any Promise<[String]> {
    .async {
      guard let scan = try await DocumentScanner.present() else { return [] }
      return try saveDocument(scan)
    }
  }

  func recognizeText(path: String) throws -> any Promise<String> {
    .async(.userInitiated) {
      let url = URL(fileURLWithPath: path)
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
      else { throw RuntimeError("camera: unreadable image.") }
      let raw = (properties[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value ?? 1
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.automaticallyDetectsLanguage = true
      try VNImageRequestHandler(url: url, orientation: CGImagePropertyOrientation(rawValue: raw) ?? .up, options: [:])
        .perform([request])
      return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
    }
  }

  func scanImage(path: String, types: [BarcodeType]) throws -> any Promise<[ScannedBarcode]> {
    let url = URL(fileURLWithPath: path)
    return .async(.userInitiated) {
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
        var width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
        var height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue
      else { throw RuntimeError("\(path) is not an image file.") }
      let raw = (properties[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value ?? 1
      let orientation = CGImagePropertyOrientation(rawValue: raw) ?? .up
      // Orientations 5 to 8 rotate by 90 degrees; Vision reports bounds in the upright image.
      if raw >= 5 { swap(&width, &height) }

      let request = VNDetectBarcodesRequest()
      #if targetEnvironment(simulator)
        // The Simulator can't run the model newer revisions use; the first revision reads codes
        // without it.
        request.revision = VNDetectBarcodesRequestRevision1
      #endif
      // Set after the revision, which resets them.
      request.symbologies = types.flatMap(symbologies)
      try VNImageRequestHandler(url: url, orientation: orientation, options: [:]).perform([request])
      // Vision can find one code several times, such as once per scan line of a 1D barcode:
      // those become one barcode, with the box around all of them.
      var found: [(type: BarcodeType, data: String, box: CGRect)] = []
      for observation in request.results ?? [] {
        guard let type = barcodeType(observation.symbology), types.contains(type),
          let data = observation.payloadStringValue
        else { continue }
        if let index = found.firstIndex(where: { $0.type == type && $0.data == data }) {
          found[index].box = found[index].box.union(observation.boundingBox)
        } else {
          found.append((type, data, observation.boundingBox))
        }
      }
      return found.map { code in
        // Vision's box is normalized, with the origin at the bottom left.
        ScannedBarcode(
          type: code.type,
          data: code.data,
          x: code.box.minX * width,
          y: (1 - code.box.maxY) * height,
          width: code.box.width * width,
          height: code.box.height * height
        )
      }
    }
  }
}

internal import AVFoundation
internal import Vision

/// The capture metadata type for each barcode format, for live scanning.
func metadataType(_ type: BarcodeType) -> AVMetadataObject.ObjectType {
  switch type {
  case .qr: .qr
  case .aztec: .aztec
  case .datamatrix: .dataMatrix
  case .pdf417: .pdf417
  case .ean13: .ean13
  case .ean8: .ean8
  case .upcE: .upce
  case .code128: .code128
  case .code39: .code39
  case .code93: .code93
  case .itf14: .itf14
  case .codabar: .codabar
  }
}

/// The barcode format of a capture metadata type, or nil for one flyck doesn't report.
func barcodeType(_ type: AVMetadataObject.ObjectType) -> BarcodeType? {
  switch type {
  case .qr: .qr
  case .aztec: .aztec
  case .dataMatrix: .datamatrix
  case .pdf417: .pdf417
  case .ean13: .ean13
  case .ean8: .ean8
  case .upce: .upcE
  case .code128: .code128
  case .code39, .code39Mod43: .code39
  case .code93: .code93
  case .itf14: .itf14
  case .codabar: .codabar
  default: nil
  }
}

/// The Vision symbologies for each barcode format, for still images.
func symbologies(_ type: BarcodeType) -> [VNBarcodeSymbology] {
  switch type {
  case .qr: [.qr]
  case .aztec: [.aztec]
  case .datamatrix: [.dataMatrix]
  case .pdf417: [.pdf417]
  case .ean13: [.ean13]
  case .ean8: [.ean8]
  case .upcE: [.upce]
  case .code128: [.code128]
  case .code39: [.code39, .code39Checksum, .code39FullASCII, .code39FullASCIIChecksum]
  case .code93: [.code93, .code93i]
  case .itf14: [.itf14]
  case .codabar: [.codabar]
  }
}

/// The barcode format of a Vision symbology, or nil for one flyck doesn't report.
func barcodeType(_ symbology: VNBarcodeSymbology) -> BarcodeType? {
  switch symbology {
  case .qr: .qr
  case .aztec: .aztec
  case .dataMatrix: .datamatrix
  case .pdf417: .pdf417
  case .ean13: .ean13
  case .ean8: .ean8
  case .upce: .upcE
  case .code128: .code128
  case .code39, .code39Checksum, .code39FullASCII, .code39FullASCIIChecksum: .code39
  case .code93, .code93i: .code93
  case .itf14: .itf14
  case .codabar: .codabar
  default: nil
  }
}

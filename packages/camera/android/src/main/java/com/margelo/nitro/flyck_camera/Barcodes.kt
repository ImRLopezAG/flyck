package com.margelo.nitro.flyck_camera

import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.NotFoundException
import com.google.zxing.Result
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.GenericMultipleBarcodeReader

/** The ZXing format for each barcode format. */
internal fun BarcodeType.zxing(): BarcodeFormat =
  when (this) {
    BarcodeType.QR -> BarcodeFormat.QR_CODE
    BarcodeType.AZTEC -> BarcodeFormat.AZTEC
    BarcodeType.DATAMATRIX -> BarcodeFormat.DATA_MATRIX
    BarcodeType.PDF417 -> BarcodeFormat.PDF_417
    BarcodeType.EAN13 -> BarcodeFormat.EAN_13
    BarcodeType.EAN8 -> BarcodeFormat.EAN_8
    BarcodeType.UPC_E -> BarcodeFormat.UPC_E
    BarcodeType.CODE128 -> BarcodeFormat.CODE_128
    BarcodeType.CODE39 -> BarcodeFormat.CODE_39
    BarcodeType.CODE93 -> BarcodeFormat.CODE_93
    BarcodeType.ITF14 -> BarcodeFormat.ITF
    BarcodeType.CODABAR -> BarcodeFormat.CODABAR
  }

/** The barcode format of a ZXing format, or null for one flyck doesn't report. */
internal fun BarcodeFormat.flyck(): BarcodeType? =
  BarcodeType.values().firstOrNull { it.zxing() == this }

/** Bounds in the decoded image's pixels: the box around the points the decoder found. */
internal class PixelBox(val left: Float, val top: Float, val right: Float, val bottom: Float)

internal class Decoded(val type: BarcodeType, val data: String, val box: PixelBox)

/**
 * Decodes every barcode of the given formats in an image. One reader per caller: ZXing readers
 * keep state between calls.
 */
internal class BarcodeDecoder(types: Array<BarcodeType>, tryHarder: Boolean) {
  private val hints: Map<DecodeHintType, Any> =
    buildMap {
      put(DecodeHintType.POSSIBLE_FORMATS, types.map { it.zxing() })
      if (tryHarder) put(DecodeHintType.TRY_HARDER, true)
      // ZXing's ITF reads interleaved 2 of 5 codes of several lengths; ITF-14 is the 14-digit one.
      if (BarcodeType.ITF14 in types) put(DecodeHintType.ALLOWED_LENGTHS, intArrayOf(14))
    }
  private val reader = MultiFormatReader().apply { setHints(hints) }
  private val multiple = GenericMultipleBarcodeReader(reader)

  fun decode(source: LuminanceSource): List<Decoded> {
    val results: Array<Result> =
      try {
        multiple.decodeMultiple(BinaryBitmap(HybridBinarizer(source)), hints)
      } catch (_: NotFoundException) {
        emptyArray()
      } finally {
        reader.reset()
      }
    return results.mapNotNull { result ->
      val type = result.barcodeFormat.flyck() ?: return@mapNotNull null
      if (type == BarcodeType.ITF14 && result.text.length != 14) return@mapNotNull null
      val points = result.resultPoints?.filterNotNull().orEmpty()
      val box =
        if (points.isEmpty()) PixelBox(0f, 0f, 0f, 0f)
        else PixelBox(points.minOf { it.x }, points.minOf { it.y }, points.maxOf { it.x }, points.maxOf { it.y })
      Decoded(type, result.text, box)
    }
  }
}

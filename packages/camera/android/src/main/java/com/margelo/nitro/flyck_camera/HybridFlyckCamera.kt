package com.margelo.nitro.flyck_camera

import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import com.google.zxing.RGBLuminanceSource
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Images are scanned at most this many pixels on their longer side, which barcodes read well at. */
private const val MAX_SCAN_SIDE = 2048

/** Whether the device has a camera facing that way. */
internal fun hasCamera(facing: CameraFacing): Boolean {
  val packages = AndroidHost.context.packageManager
  return when (facing) {
    CameraFacing.BACK -> packages.hasSystemFeature(PackageManager.FEATURE_CAMERA)
    CameraFacing.FRONT -> packages.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)
  }
}

/** What the device has, and barcodes in still images with ZXing. */
class HybridFlyckCamera : HybridFlyckCameraSpec() {
  override fun isAvailable(facing: CameraFacing): Boolean = hasCamera(facing)

  override fun scanDocument(): Promise<Array<String>> = Promise.async { captureDocument() }

  override fun recognizeText(path: String): Promise<String> = Promise.async { readText(path) }

  override fun scanImage(path: String, types: Array<BarcodeType>): Promise<Array<ScannedBarcode>> =
    Promise.async {
      withContext(Dispatchers.Default) {
        val file = File(path)
        if (!file.isFile) throw IOException("$path is not a file.")
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("$path is not an image file.")
        // Large photos are scanned smaller; the bounds are scaled back to the file's pixels.
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > MAX_SCAN_SIDE) sample *= 2
        val decoded =
          BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw IOException("$path could not be decoded.")
        val rotation = runCatching { ExifInterface(file.path).rotationDegrees }.getOrDefault(0)
        val upright =
          if (rotation == 0) decoded
          else
            Bitmap.createBitmap(
              decoded, 0, 0, decoded.width, decoded.height, Matrix().apply { postRotate(rotation.toFloat()) }, true,
            )
        val pixels = IntArray(upright.width * upright.height)
        upright.getPixels(pixels, 0, upright.width, 0, 0, upright.width, upright.height)
        val source = RGBLuminanceSource(upright.width, upright.height, pixels)
        val scale = sample.toDouble()
        BarcodeDecoder(types, tryHarder = true)
          .decode(source)
          .map {
            ScannedBarcode(
              type = it.type,
              data = it.data,
              x = it.box.left * scale,
              y = it.box.top * scale,
              width = (it.box.right - it.box.left) * scale,
              height = (it.box.bottom - it.box.top) * scale,
            )
          }
          .toTypedArray()
      }
    }

  companion object : HybridFlyckCameraSpec.Companion {
    override fun constructor() = HybridFlyckCamera()
  }
}

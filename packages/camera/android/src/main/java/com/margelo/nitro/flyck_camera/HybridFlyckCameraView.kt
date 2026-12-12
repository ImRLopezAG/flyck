package com.margelo.nitro.flyck_camera

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.os.Handler
import android.os.Looper
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCase
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.Observer
import com.google.zxing.PlanarYUVLuminanceSource
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** Runs a JavaScript callback, reporting what it throws instead of crashing the camera. */
private inline fun report(call: () -> Unit) {
  try {
    call()
  } catch (error: Throwable) {
    android.util.Log.e("FlyckCamera", "A camera callback threw.", error)
  }
}

/** A frame's luminance, turned upright, and the size it has then. */
private class UprightFrame(val luminance: ByteArray, val width: Int, val height: Int)

/** Copies the Y plane of a YUV frame into a tight array, turned by `rotation` degrees clockwise. */
private fun upright(image: ImageProxy, rotation: Int): UprightFrame {
  val plane = image.planes[0]
  val buffer = plane.buffer
  val rowStride = plane.rowStride
  val pixelStride = plane.pixelStride
  val width = image.width
  val height = image.height
  val source = ByteArray(width * height)
  for (row in 0 until height) {
    for (column in 0 until width) source[row * width + column] = buffer.get(row * rowStride + column * pixelStride)
  }
  return when (rotation) {
    90 -> {
      val out = ByteArray(source.size)
      for (row in 0 until height) for (column in 0 until width) out[column * height + (height - 1 - row)] = source[row * width + column]
      UprightFrame(out, height, width)
    }
    180 -> UprightFrame(source.reversedArray(), width, height)
    270 -> {
      val out = ByteArray(source.size)
      for (row in 0 until height) for (column in 0 until width) out[(width - 1 - column) * height + row] = source[row * width + column]
      UprightFrame(out, height, width)
    }
    else -> UprightFrame(source, width, height)
  }
}

/**
 * The camera preview, photos and live barcode scanning with CameraX. The camera is bound to the
 * activity's lifecycle while `active` is on and the view is in a window, so it also pauses with the
 * app.
 */
class HybridFlyckCameraView private constructor(
  private val shell: Shell,
  override val nativeState: ViewState,
) : HybridFlyckCameraViewSpec(), NativeView, ViewOperations by nativeState, AutoCloseable {
  private val previewView =
    PreviewView(shell.context).apply {
      // A TextureView: it clips and layers with the views around it, which a SurfaceView doesn't.
      implementationMode = PreviewView.ImplementationMode.COMPATIBLE
      scaleType = PreviewView.ScaleType.FILL_CENTER
    }
  private val main = Handler(Looper.getMainLooper())
  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val photoExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private var provider: ProcessCameraProvider? = null
  private var bound: List<UseCase> = emptyList()
  private var imageCapture: ImageCapture? = null
  private var attached = false
  private var needsUpdate = true
  private var waitingForPermission = false
  private var readyReported = false
  private var closed = false
  /** Bumped on every bind and unbind, so a provider that arrives after a newer change does nothing. */
  private var generation = 0

  override var facing: CameraFacing = CameraFacing.BACK
    set(value) {
      if (field != value) needsUpdate = true
      field = value
    }
  override var flash: CameraFlash = CameraFlash.OFF
    set(value) {
      field = value
      imageCapture?.flashMode = flashMode()
    }
  override var active: Boolean = true
    set(value) {
      if (field != value) needsUpdate = true
      field = value
    }
  override var barcodeTypes: Array<BarcodeType> = emptyArray()
    set(value) {
      if (!field.contentEquals(value)) needsUpdate = true
      field = value
    }
  override var onReady: Callback<() -> Unit>? = null
  override var onError: Callback<(code: String, message: String) -> Unit>? = null
  override var onBarcodes: Callback<(barcodes: Array<ScannedBarcode>) -> Unit>? = null

  private val streaming =
    Observer<PreviewView.StreamState> { state ->
      if (state == PreviewView.StreamState.STREAMING && !readyReported) {
        readyReported = true
        report { onReady?.callSync() }
      }
    }

  private val lifecycle =
    object : DefaultLifecycleObserver {
      // Access granted in Settings or a prompt while the view waited: start now.
      override fun onResume(owner: LifecycleOwner) {
        if (waitingForPermission) update()
      }
    }

  init {
    nativeState.bind(this)
    RuntimeResources.register(this)
    shell.addView(previewView)
    shell.onAttached = { inWindow ->
      attached = inWindow
      update()
    }
    previewView.previewStreamState.observeForever(streaming)
    AndroidHost.activity.lifecycle.addObserver(lifecycle)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    if (!needsUpdate) return
    needsUpdate = false
    update()
  }

  private fun fail(code: String, message: String) {
    report { onError?.callSync(code, message) }
  }

  private fun flashMode(): Int =
    when (flash) {
      CameraFlash.OFF -> ImageCapture.FLASH_MODE_OFF
      CameraFlash.ON -> ImageCapture.FLASH_MODE_ON
      CameraFlash.AUTO -> ImageCapture.FLASH_MODE_AUTO
    }

  /** Binds, rebinds or unbinds the camera to match the props and the window. */
  private fun update() {
    if (closed || !active || !attached) return unbind()
    val context = shell.context
    // A missing camera comes first: asking for access to it would be pointless.
    if (!hasCamera(facing)) {
      unbind()
      return fail("unavailable", "This device has no ${if (facing == CameraFacing.FRONT) "front" else "back"} camera.")
    }
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      unbind()
      if (!waitingForPermission) {
        waitingForPermission = true
        fail("permission", "Camera access isn't granted. Ask for it with permissions.request(\"camera\").")
      }
      return
    }
    waitingForPermission = false
    val started = ++generation
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener(
      {
        if (started != generation) return@addListener
        val provider =
          try {
            future.get()
          } catch (error: Exception) {
            return@addListener fail("camera", error.message ?: "The camera couldn't start.")
          }
        bind(provider, started)
      },
      ContextCompat.getMainExecutor(context),
    )
  }

  private fun bind(provider: ProcessCameraProvider, started: Int) {
    val selector = if (facing == CameraFacing.FRONT) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
    val available = runCatching { provider.hasCamera(selector) }.getOrDefault(false)
    unbindUseCases()
    if (!available) return fail("unavailable", "This device has no ${if (facing == CameraFacing.FRONT) "front" else "back"} camera.")
    val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
    val capture =
      ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).setFlashMode(flashMode()).build()
    val useCases = mutableListOf<UseCase>(preview, capture)
    if (barcodeTypes.isNotEmpty()) {
      val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
      analysis.setAnalyzer(analysisExecutor, scanner(barcodeTypes.copyOf(), facing == CameraFacing.FRONT, started))
      useCases += analysis
    }
    try {
      provider.bindToLifecycle(AndroidHost.activity, selector, *useCases.toTypedArray())
    } catch (error: Exception) {
      return fail("camera", error.message ?: "The camera couldn't start.")
    }
    this.provider = provider
    bound = useCases
    imageCapture = capture
    readyReported = false
  }

  private fun unbindUseCases() {
    if (bound.isNotEmpty()) provider?.unbind(*bound.toTypedArray())
    bound = emptyList()
    imageCapture = null
  }

  private fun unbind() {
    generation++
    unbindUseCases()
  }

  /** Reads barcodes from each analysis frame, off the main thread, and reports them in view points. */
  private fun scanner(types: Array<BarcodeType>, mirrored: Boolean, started: Int): ImageAnalysis.Analyzer {
    val decoder = BarcodeDecoder(types, tryHarder = false)
    return ImageAnalysis.Analyzer { image ->
      val found =
        try {
          val frame = upright(image, image.imageInfo.rotationDegrees)
          val luminance = PlanarYUVLuminanceSource(frame.luminance, frame.width, frame.height, 0, 0, frame.width, frame.height, false)
          decoder.decode(luminance) to frame
        } catch (error: Exception) {
          android.util.Log.w("FlyckCamera", "Could not scan a frame.", error)
          null
        } finally {
          image.close()
        }
      if (found == null || found.first.isEmpty()) return@Analyzer
      val (decoded, frame) = found
      main.post {
        if (started != generation) return@post
        report { onBarcodes?.callSync(toView(decoded, frame.width, frame.height, mirrored)) }
      }
    }
  }

  /** Maps boxes in an upright frame to the preview's points, as FILL_CENTER scales and crops it. */
  private fun toView(decoded: List<Decoded>, frameWidth: Int, frameHeight: Int, mirrored: Boolean): Array<ScannedBarcode> {
    val viewWidth = previewView.width.toFloat()
    val viewHeight = previewView.height.toFloat()
    val scale = maxOf(viewWidth / frameWidth, viewHeight / frameHeight)
    val dx = (viewWidth - frameWidth * scale) / 2
    val dy = (viewHeight - frameHeight * scale) / 2
    val density = previewView.resources.displayMetrics.density
    return decoded
      .map {
        var left = it.box.left * scale + dx
        var right = it.box.right * scale + dx
        // The front camera's preview is mirrored.
        if (mirrored) left = (viewWidth - right).also { right = viewWidth - left }
        val top = it.box.top * scale + dy
        val bottom = it.box.bottom * scale + dy
        ScannedBarcode(
          type = it.type,
          data = it.data,
          x = (left / density).toDouble(),
          y = (top / density).toDouble(),
          width = ((right - left) / density).toDouble(),
          height = ((bottom - top) / density).toDouble(),
        )
      }
      .toTypedArray()
  }

  override fun takePhoto(quality: Double): Promise<CameraPhoto> {
    val promise = Promise<CameraPhoto>()
    val capture = imageCapture
    if (capture == null) {
      promise.reject(IOException("camera: the camera isn't running."))
      return promise
    }
    capture.flashMode = flashMode()
    val jpegQuality = (quality.coerceIn(0.0, 1.0) * 100).toInt()
    capture.takePicture(
      photoExecutor,
      object : ImageCapture.OnImageCapturedCallback() {
        override fun onCaptureSuccess(image: ImageProxy) {
          try {
            val rotation = image.imageInfo.rotationDegrees
            val buffer = image.planes[0].buffer
            val bytes = ByteArray(buffer.remaining()).also { buffer.get(it) }
            image.close()
            val decoded =
              BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw IOException("camera: the camera returned no photo.")
            // The sensor's pixels are turned upright, so the file needs no EXIF orientation.
            val upright =
              if (rotation == 0) decoded
              else Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, Matrix().apply { postRotate(rotation.toFloat()) }, true)
            val folder = File(AndroidHost.context.cacheDir, "flyck-camera").apply { mkdirs() }
            val file = File(folder, "${UUID.randomUUID()}.jpg")
            FileOutputStream(file).use { upright.compress(Bitmap.CompressFormat.JPEG, jpegQuality, it) }
            promise.resolve(CameraPhoto(path = file.path, width = upright.width.toDouble(), height = upright.height.toDouble()))
          } catch (error: Throwable) {
            image.close()
            promise.reject(error)
          }
        }

        override fun onError(exception: ImageCaptureException) {
          promise.reject(IOException("camera: ${exception.message}", exception))
        }
      },
    )
    return promise
  }

  override fun close() {
    // CameraX and LiveData want the main thread; the runtime may release the view from another.
    if (Looper.myLooper() != Looper.getMainLooper()) {
      main.post { close() }
      return
    }
    if (closed) return
    closed = true
    unbind()
    previewView.previewStreamState.removeObserver(streaming)
    runCatching { AndroidHost.activity.lifecycle.removeObserver(lifecycle) }
    analysisExecutor.shutdown()
    photoExecutor.shutdown()
  }

  override fun dispose() {
    close()
    super.dispose()
  }

  /** The view Nitro lays out; the preview fills it. */
  private class Shell(context: Context) : NitroViewGroup(context) {
    var onAttached: ((Boolean) -> Unit)? = null

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val width = MeasureSpec.getSize(widthMeasureSpec)
      val height = MeasureSpec.getSize(heightMeasureSpec)
      for (index in 0 until childCount)
        getChildAt(index).measure(
          MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
          MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
        )
      setMeasuredDimension(width, height)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      for (index in 0 until childCount) getChildAt(index).layout(0, 0, r - l, b - t)
    }

    override fun onAttachedToWindow() {
      super.onAttachedToWindow()
      onAttached?.invoke(true)
    }

    override fun onDetachedFromWindow() {
      super.onDetachedFromWindow()
      onAttached?.invoke(false)
    }
  }

  companion object : HybridFlyckCameraViewSpec.Companion {
    override fun constructor(): HybridFlyckCameraView {
      val shell = Shell(AndroidHost.context)
      return HybridFlyckCameraView(shell, ViewState(shell))
    }
  }
}

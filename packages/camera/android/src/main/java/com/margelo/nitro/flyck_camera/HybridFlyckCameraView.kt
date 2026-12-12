package com.margelo.nitro.flyck_camera

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCase
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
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

/**
 * Photos go to `flyck-camera/` in the cache directory. The previous launch's photos are deleted
 * before the first one of this launch, so they don't pile up; apps move a photo to keep it.
 */
private val photoFolder: File by lazy {
  File(AndroidHost.context.cacheDir, "flyck-camera").apply {
    deleteRecursively()
    mkdirs()
  }
}

/** The EXIF orientation that shows a sensor image turned `degrees` clockwise. */
private fun exifOrientation(degrees: Int): Int =
  when (degrees) {
    90 -> ExifInterface.ORIENTATION_ROTATE_90
    180 -> ExifInterface.ORIENTATION_ROTATE_180
    270 -> ExifInterface.ORIENTATION_ROTATE_270
    else -> ExifInterface.ORIENTATION_NORMAL
  }

/**
 * Turns the Y plane of YUV frames upright for ZXing, reusing its arrays from frame to frame. One
 * per analyzer: the analyzer runs on a single thread.
 */
private class FrameReader {
  private var source = ByteArray(0)
  private var turned = ByteArray(0)
  var width = 0
    private set
  var height = 0
    private set

  /** Reads the frame turned by `rotation` degrees clockwise, and returns its luminance. */
  fun read(image: ImageProxy, rotation: Int): ByteArray {
    val plane = image.planes[0]
    val buffer = plane.buffer
    val rowStride = plane.rowStride
    val pixelStride = plane.pixelStride
    val frameWidth = image.width
    val frameHeight = image.height
    val size = frameWidth * frameHeight
    if (source.size != size) source = ByteArray(size)
    if (pixelStride == 1) {
      // A row at a time; the plane's rows may be padded past the frame's width.
      for (row in 0 until frameHeight) {
        buffer.position(row * rowStride)
        buffer.get(source, row * frameWidth, frameWidth)
      }
    } else {
      for (row in 0 until frameHeight) {
        for (column in 0 until frameWidth) source[row * frameWidth + column] = buffer.get(row * rowStride + column * pixelStride)
      }
    }
    if (rotation == 0) {
      width = frameWidth
      height = frameHeight
      return source
    }
    if (turned.size != size) turned = ByteArray(size)
    when (rotation) {
      90 -> for (row in 0 until frameHeight) for (column in 0 until frameWidth) turned[column * frameHeight + (frameHeight - 1 - row)] = source[row * frameWidth + column]
      270 -> for (row in 0 until frameHeight) for (column in 0 until frameWidth) turned[(frameWidth - 1 - column) * frameHeight + row] = source[row * frameWidth + column]
      else -> for (index in 0 until size) turned[size - 1 - index] = source[index]
    }
    width = if (rotation == 180) frameWidth else frameHeight
    height = if (rotation == 180) frameHeight else frameWidth
    return turned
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
  private var camera: Camera? = null
  private var imageCapture: ImageCapture? = null
  /** The activity lifecycle observed while the view is in a window: the current activity's. */
  private var observedLifecycle: Lifecycle? = null
  private var attached = false
  private var needsUpdate = true
  private var waitingForPermission = false
  private var readyReported = false
  private var stateErrorReported = false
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

  /** Errors after binding, such as another app taking the camera or a policy disabling it. */
  private val cameraState =
    Observer<CameraState> { state ->
      val error = state.error
      if (error == null) {
        if (state.type == CameraState.Type.OPEN) stateErrorReported = false
        return@Observer
      }
      if (stateErrorReported) return@Observer
      stateErrorReported = true
      val reason =
        when (error.code) {
          CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Another app is using the camera."
          CameraState.ERROR_CAMERA_DISABLED -> "The camera is disabled on this device."
          CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "Do Not Disturb is blocking the camera."
          else -> "The camera stopped (error ${error.code})."
        }
      fail("camera", reason)
    }

  private val lifecycle =
    object : DefaultLifecycleObserver {
      // Access granted in Settings or a prompt while the view waited: start now.
      override fun onResume(owner: LifecycleOwner) {
        if (waitingForPermission) update()
      }

      // CameraX stops the camera with the activity; onReady fires again when it streams again.
      override fun onStop(owner: LifecycleOwner) {
        readyReported = false
      }
    }

  init {
    nativeState.bind(this)
    RuntimeResources.register(this)
    shell.addView(previewView)
    shell.onAttached = { inWindow ->
      attached = inWindow
      // Observed only while in a window, and always the current activity's: the activity holds the
      // observer, so a view left off-window can be collected, and a recreated activity is followed.
      observedLifecycle?.removeObserver(lifecycle)
      observedLifecycle = if (inWindow) AndroidHost.activity.lifecycle.also { it.addObserver(lifecycle) } else null
      update()
    }
    previewView.previewStreamState.observeForever(streaming)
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
    val camera =
      try {
        provider.bindToLifecycle(AndroidHost.activity, selector, *useCases.toTypedArray())
      } catch (error: Exception) {
        return fail("camera", error.message ?: "The camera couldn't start.")
      }
    this.provider = provider
    this.camera = camera
    bound = useCases
    imageCapture = capture
    readyReported = false
    stateErrorReported = false
    camera.cameraInfo.cameraState.observeForever(cameraState)
  }

  private fun unbindUseCases() {
    camera?.cameraInfo?.cameraState?.removeObserver(cameraState)
    camera = null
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
    val reader = FrameReader()
    return ImageAnalysis.Analyzer { image ->
      val decoded =
        try {
          val luminance = reader.read(image, image.imageInfo.rotationDegrees)
          decoder.decode(PlanarYUVLuminanceSource(luminance, reader.width, reader.height, 0, 0, reader.width, reader.height, false))
        } catch (error: Exception) {
          android.util.Log.w("FlyckCamera", "Could not scan a frame.", error)
          emptyList()
        } finally {
          image.close()
        }
      if (decoded.isEmpty()) return@Analyzer
      val frameWidth = reader.width
      val frameHeight = reader.height
      main.post {
        if (started != generation) return@post
        report { onBarcodes?.callSync(toView(decoded, frameWidth, frameHeight, mirrored)) }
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
            // Encoded again at the quality asked for. The pixels stay as the sensor sees them, with
            // an EXIF orientation that shows them upright, as on iOS: one bitmap, not a turned copy.
            val bitmap =
              BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: throw IOException("camera: the camera returned no photo.")
            val turned = rotation % 180 != 0
            val width = (if (turned) bitmap.height else bitmap.width).toDouble()
            val height = (if (turned) bitmap.width else bitmap.height).toDouble()
            val file = File(photoFolder, "${UUID.randomUUID()}.jpg")
            try {
              FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.JPEG, jpegQuality, it) }
            } finally {
              bitmap.recycle()
            }
            ExifInterface(file.path).apply {
              setAttribute(ExifInterface.TAG_ORIENTATION, exifOrientation(rotation).toString())
              saveAttributes()
            }
            promise.resolve(CameraPhoto(path = file.path, width = width, height = height))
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
    observedLifecycle?.removeObserver(lifecycle)
    observedLifecycle = null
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

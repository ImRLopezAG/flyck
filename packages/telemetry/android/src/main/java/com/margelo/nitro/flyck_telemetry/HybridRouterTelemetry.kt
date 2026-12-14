package com.margelo.nitro.flyck_telemetry

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.view.Choreographer
// perf — begin
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.HandlerThread
import android.system.Os
import android.system.OsConstants
import android.view.Display
import android.view.FrameMetrics
import android.view.Window
import java.io.File
// perf — end
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost

/** Native clock and reconnect events, instantiated only for enabled telemetry. */
class HybridRouterTelemetry : HybridRouterTelemetrySpec() {
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var manager: ConnectivityManager? = null
  // perf — begin
  private var displayCallbacks: DisplayCallbacks? = null
  private var releaseDisplayCallbacks: (() -> Unit)? = null
  /** The live main thread watchdog; guarded by this object's lock. */
  private var watchdog: MainThreadWatchdog? = null
  private var releaseWatchdog: (() -> Unit)? = null
  // perf — end

  override fun setConsent(consent: Boolean) { TelemetrySentry.setConsent(AndroidHost.context.applicationContext, consent) }

  override fun captureEnvelope(envelope: String) { TelemetrySentry.capture(envelope) }
  override fun addBreadcrumb(breadcrumb: String) { TelemetrySentry.breadcrumb(breadcrumb) }

  override fun firstDraw(callback: Callback<(Double, Double) -> Unit>) {
    if (drawn) return
    drawn = true
    val start = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime())
    Handler(Looper.getMainLooper()).post {
      Choreographer.getInstance().postFrameCallback {
        Choreographer.getInstance().postFrameCallback {
          callback.callAndForget(System.currentTimeMillis().toDouble(), start.toDouble())
        }
      }
    }
  }

  override fun observeConnectivity(callback: Callback<(Boolean) -> Unit>) {
    val context = AndroidHost.context.applicationContext
    val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    manager = connectivity
    fun online(): Boolean {
      val capabilities = connectivity.getNetworkCapabilities(connectivity.activeNetwork) ?: return false
      return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }
    val listener = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) { callback.callAndForget(online()) }
      override fun onLost(network: Network) { callback.callAndForget(online()) }
      override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) { callback.callAndForget(online()) }
    }
    // Apps without ACCESS_NETWORK_STATE can still provide their monitor through setOnline.
    try {
      callback.callAndForget(online())
      connectivity.registerDefaultNetworkCallback(listener)
      networkCallback = listener
      // The system keeps the callback until it is unregistered, past this runtime's close.
      com.margelo.nitro.flyck.RuntimeListeners.add {
        runCatching { connectivity.unregisterNetworkCallback(listener) }
        if (networkCallback === listener) networkCallback = null
      }
    } catch (_: SecurityException) { callback.callAndForget(false) }
  }

  // perf — begin
  override fun observeDisplayCallbacks(windowMs: Double, callback: Callback<(window: DisplayCallbackWindow) -> Unit>) {
    val window = (if (windowMs.isFinite()) windowMs else 1000.0).coerceIn(250.0, 10_000.0)
    val refresh = runCatching {
      val displays = AndroidHost.context.applicationContext.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
      displays.getDisplay(Display.DEFAULT_DISPLAY)?.refreshRate
    }.getOrNull()?.takeIf { it > 0f } ?: 60f
    main.post {
      stopOnMain()
      val callbacks = DisplayCallbacks((window * 1_000_000).toLong(), 1_000_000_000.0 / refresh) { callback.callAndForget(it) }
      displayCallbacks = callbacks
      callbacks.start()
      // The callback can't be called once this runtime closes; stop with it.
      releaseDisplayCallbacks = com.margelo.nitro.flyck.RuntimeListeners.add {
        main.post {
          callbacks.stop()
          if (displayCallbacks === callbacks) {
            displayCallbacks = null
            releaseDisplayCallbacks = null
          }
        }
      }
    }
  }

  override fun stopDisplayCallbacks() {
    main.post { stopOnMain() }
  }

  private fun stopOnMain() {
    displayCallbacks?.stop()
    displayCallbacks = null
    val release = releaseDisplayCallbacks
    releaseDisplayCallbacks = null
    release?.invoke()
  }

  override fun processMemory(): ProcessMemory? {
    // statm's second field is resident pages; cheaper than Debug.getMemoryInfo, which walks smaps.
    val resident = runCatching { File("/proc/self/statm").readText().trim().split(' ')[1].toLong() }.getOrNull() ?: return null
    val page = runCatching { Os.sysconf(OsConstants._SC_PAGESIZE) }.getOrNull()?.takeIf { it > 0 } ?: return null
    return ProcessMemory((resident * page).toDouble(), ProcessMemoryMeasure.RESIDENTSETSIZE)
  }

  override fun gpuSupport(): GpuSupport =
    GpuSupport(if (gpuAvailable) GpuSupportStatus.SUPPORTED else GpuSupportStatus.OSTOOOLD, GpuMeasure.FRAMEGPUDURATION)

  override fun observeGpu(windowMs: Double, callback: Callback<(window: GpuWindow) -> Unit>) {
    if (!gpuAvailable) return
    val window = (if (windowMs.isFinite()) windowMs else 1000.0).coerceIn(250.0, 10_000.0)
    main.post {
      stopGpuOnMain()
      val gpu = FrameGpu((window * 1_000_000).toLong()) { callback.callAndForget(it) }
      frameGpu = gpu
      gpu.attach(runCatching { AndroidHost.activity.window }.getOrNull())
      // The callback can't be called once this runtime closes; stop with it.
      releaseGpu = com.margelo.nitro.flyck.RuntimeListeners.add {
        main.post {
          gpu.stop()
          if (frameGpu === gpu) {
            frameGpu = null
            releaseGpu = null
          }
        }
      }
    }
  }

  override fun stopGpu() {
    main.post { stopGpuOnMain() }
  }

  override fun observeMainThread(windowMs: Double, callback: Callback<(window: MainThreadWindow) -> Unit>) {
    val window = (if (windowMs.isFinite()) windowMs else 1000.0).coerceIn(250.0, 10_000.0)
    // Not through the main thread: the watchdog must start even while the main thread is busy.
    val next = MainThreadWatchdog(window.toLong()) { callback.callAndForget(it) }
    val previous: MainThreadWatchdog?
    val previousRelease: (() -> Unit)?
    synchronized(this) {
      previous = watchdog
      previousRelease = releaseWatchdog
      watchdog = next
      // The callback can't be called once this runtime closes; stop with it.
      releaseWatchdog = com.margelo.nitro.flyck.RuntimeListeners.add {
        next.stop()
        synchronized(this) {
          if (watchdog === next) {
            watchdog = null
            releaseWatchdog = null
          }
        }
      }
    }
    previous?.stop()
    previousRelease?.invoke()
    next.start()
  }

  override fun stopMainThread() {
    val current: MainThreadWatchdog?
    val release: (() -> Unit)?
    synchronized(this) {
      current = watchdog
      release = releaseWatchdog
      watchdog = null
      releaseWatchdog = null
    }
    current?.stop()
    release?.invoke()
  }
  // perf — end

  companion object : HybridRouterTelemetrySpec.Companion {
    // perf — begin
    private val main = Handler(Looper.getMainLooper())
    /** FrameMetrics.GPU_DURATION arrived in Android 12. */
    private val gpuAvailable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    /** The live GPU observation; main thread only. One per process, like the activity it follows. */
    private var frameGpu: FrameGpu? = null
    private var releaseGpu: (() -> Unit)? = null

    private fun stopGpuOnMain() {
      frameGpu?.stop()
      frameGpu = null
      val release = releaseGpu
      releaseGpu = null
      release?.invoke()
    }

    /** A recreated activity has a new window; the live observation follows it. Main thread. */
    internal fun attachGpu(window: Window?) {
      frameGpu?.attach(window)
    }

    internal fun detachGpu(window: Window) {
      frameGpu?.detachIfCurrent(window)
    }
    // perf — end
    private var drawn = false

    override fun constructor() = HybridRouterTelemetry()
  }
}

// perf — begin
/** Aggregates intervals between consecutive Choreographer vsync timestamps into bounded windows. Main thread only. */
private class DisplayCallbacks(
  private val windowNanos: Long,
  private val expectedNanos: Double,
  private val report: (DisplayCallbackWindow) -> Unit,
) : Choreographer.FrameCallback {
  private var running = false
  private var start = -1L
  private var last = -1L
  private var count = 0
  private var total = 0L
  private var longest = 0L
  private var late = 0

  fun start() {
    if (running) return
    running = true
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun stop() {
    if (!running) return
    running = false
    Choreographer.getInstance().removeFrameCallback(this)
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (last >= 0) {
      val interval = frameTimeNanos - last
      count++
      total += interval
      longest = maxOf(longest, interval)
      if (interval > expectedNanos * 1.5) late++
    } else {
      start = frameTimeNanos
    }
    last = frameTimeNanos
    if (count > 0 && frameTimeNanos - start >= windowNanos) {
      report(
        DisplayCallbackWindow(
          (frameTimeNanos - start) / 1e6,
          count.toDouble(),
          expectedNanos / 1e6,
          total.toDouble() / count / 1e6,
          longest / 1e6,
          late.toDouble(),
        ),
      )
      start = frameTimeNanos
      count = 0
      total = 0
      longest = 0
      late = 0
    }
    Choreographer.getInstance().postFrameCallback(this)
  }
}
// perf — end

// perf — begin
/**
 * Development watchdog. Its own thread posts one probe at a time to the main looper and records how
 * long it waited; it also records when its own loop runs late. Times are measured on this thread,
 * so they do not depend on when JS receives the window. A probe's wait is a lower bound on how long
 * the main thread was busy, to within one probe interval. State is confined to the watchdog thread.
 */
private class MainThreadWatchdog(
  private val windowMillis: Long,
  private val report: (MainThreadWindow) -> Unit,
) {
  private class Episode(val start: Long, val end: Long)

  private val thread = HandlerThread("flyck-main-watchdog", Process.THREAD_PRIORITY_BACKGROUND)
  private lateinit var handler: Handler
  private val main = Handler(Looper.getMainLooper())
  @Volatile private var stopped = false
  // Watchdog thread only. Uptime milliseconds; wall times derive from the window's anchor.
  private var windowUptime = 0L
  private var windowWall = 0.0
  private var lastFire = 0L
  private var outstandingSent = -1L
  private var outstandingContinued = false
  private var probes = 0
  private var stalls = 0
  private var totalStall = 0L
  private var maxStall = 0L
  private var delays = 0
  private var maxDelay = 0L
  private val stallEpisodes = ArrayList<Episode>(MAX_EPISODES + 1)
  private val delayEpisodes = ArrayList<Episode>(MAX_EPISODES + 1)

  private val tick = object : Runnable {
    override fun run() {
      if (stopped) return
      fire()
      handler.postDelayed(this, PROBE_INTERVAL_MS)
    }
  }

  @Synchronized
  fun start() {
    if (stopped) return
    thread.start()
    handler = Handler(thread.looper)
    handler.post {
      val now = SystemClock.uptimeMillis()
      begin(now)
      lastFire = now
      handler.postDelayed(tick, PROBE_INTERVAL_MS)
    }
  }

  /** Idempotent; a probe still in the main queue is ignored when it runs. */
  @Synchronized
  fun stop() {
    if (stopped) return
    stopped = true
    thread.quitSafely()
  }

  private fun wall(uptime: Long) = windowWall + (uptime - windowUptime)

  private fun begin(now: Long) {
    windowUptime = now
    windowWall = System.currentTimeMillis().toDouble()
    probes = 0
    stalls = 0
    totalStall = 0
    maxStall = 0
    delays = 0
    maxDelay = 0
    stallEpisodes.clear()
    delayEpisodes.clear()
  }

  private fun keep(episodes: ArrayList<Episode>, episode: Episode) {
    episodes.add(episode)
    // Bounded: drop the shortest.
    if (episodes.size > MAX_EPISODES) episodes.minByOrNull { it.end - it.start }?.let { episodes.remove(it) }
  }

  private fun stall(start: Long, end: Long, always: Boolean) {
    val wait = maxOf(0L, end - start)
    if (!always && wait < THRESHOLD_MS) return
    stalls++
    totalStall += wait
    maxStall = maxOf(maxStall, wait)
    keep(stallEpisodes, Episode(start, end))
  }

  private fun fire() {
    val now = SystemClock.uptimeMillis()
    // This thread was not scheduled on time either: the process or device was busy or suspended.
    val due = lastFire + PROBE_INTERVAL_MS
    if (now - due >= THRESHOLD_MS) {
      delays++
      maxDelay = maxOf(maxDelay, now - due)
      keep(delayEpisodes, Episode(due, now))
    }
    lastFire = now
    if (outstandingSent < 0) {
      outstandingSent = now
      outstandingContinued = false
      val sent = now
      val watchdog = handler
      main.post {
        val answered = SystemClock.uptimeMillis()
        if (!stopped) watchdog.post { answer(sent, answered) }
      }
    }
    if (now - windowUptime < windowMillis) return
    // A probe still waiting past the threshold is reported up to now, so this window never looks
    // quiet while the main thread is blocked; the rest of its wait goes to the next window.
    if (outstandingSent >= 0 && now > outstandingSent && (outstandingContinued || now - outstandingSent >= THRESHOLD_MS)) {
      stall(outstandingSent, now, true)
      outstandingSent = now
      outstandingContinued = true
    }
    val episodes =
      stallEpisodes.map { MainThreadEpisode(MainThreadEpisodeKind.MAINTHREAD, wall(it.start), wall(it.end)) } +
        delayEpisodes.map { MainThreadEpisode(MainThreadEpisodeKind.SCHEDULER, wall(it.start), wall(it.end)) }
    report(
      MainThreadWindow(
        windowWall,
        wall(now),
        probes.toDouble(),
        PROBE_INTERVAL_MS.toDouble(),
        THRESHOLD_MS.toDouble(),
        stalls.toDouble(),
        maxStall.toDouble(),
        totalStall.toDouble(),
        delays.toDouble(),
        maxDelay.toDouble(),
        episodes.toTypedArray(),
      ),
    )
    begin(now)
  }

  private fun answer(sent: Long, answered: Long) {
    if (stopped || outstandingSent < 0) return
    // A continued probe was re-based to the window start; its original send time is `sent`.
    if (!outstandingContinued && outstandingSent != sent) return
    val start = outstandingSent
    val continued = outstandingContinued
    outstandingSent = -1L
    outstandingContinued = false
    probes++
    stall(start, maxOf(answered, start), continued)
  }

  companion object {
    const val PROBE_INTERVAL_MS = 50L
    const val THRESHOLD_MS = 50L
    const val MAX_EPISODES = 8
  }
}

/**
 * Aggregates FrameMetrics GPU durations of the frames one window renders into bounded windows. The
 * listener runs on its own thread; attach, detach and stop run on the main thread.
 */
private class FrameGpu(
  private val windowNanos: Long,
  private val report: (GpuWindow) -> Unit,
) {
  private val thread = HandlerThread("flyck-frame-gpu").apply { start() }
  private val handler = Handler(thread.looper)
  private var window: Window? = null
  @Volatile private var running = true
  // Listener thread only.
  private var start = -1L
  private var count = 0
  private var total = 0L
  private var longest = 0L

  private val listener = Window.OnFrameMetricsAvailableListener { _, metrics, _ ->
    if (running && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(metrics)
  }

  fun attach(next: Window?) {
    if (!running || next === window) return
    detach()
    if (next == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    runCatching { next.addOnFrameMetricsAvailableListener(listener, handler) }.onSuccess { window = next }
  }

  fun detachIfCurrent(previous: Window) {
    if (window === previous) detach()
  }

  private fun detach() {
    val current = window ?: return
    window = null
    // Throws when the listener was already removed, for instance with a destroyed window.
    runCatching { current.removeOnFrameMetricsAvailableListener(listener) }
  }

  fun stop() {
    if (!running) return
    running = false
    detach()
    thread.quitSafely()
  }

  @android.annotation.TargetApi(Build.VERSION_CODES.S)
  private fun add(metrics: FrameMetrics) {
    val gpu = metrics.getMetric(FrameMetrics.GPU_DURATION)
    val vsync = metrics.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP)
    if (gpu < 0 || vsync <= 0) return
    if (start < 0) start = vsync
    count++
    total += gpu
    longest = maxOf(longest, gpu)
    if (vsync - start < windowNanos) return
    report(GpuWindow(GpuMeasure.FRAMEGPUDURATION, (vsync - start) / 1e6, count.toDouble(), total / 1e6, longest / 1e6))
    start = vsync
    count = 0
    total = 0
    longest = 0
  }
}
// perf — end

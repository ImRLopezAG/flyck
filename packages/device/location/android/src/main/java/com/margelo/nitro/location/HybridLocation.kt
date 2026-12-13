package com.margelo.nitro.location

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Bundle
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/** An error whose message starts with the code the JavaScript side reads. */
private class LocationException(code: String, message: String) : Exception("$code: $message")

private fun position(location: Location): NativePosition {
  val verticalAccuracy =
    if (Build.VERSION.SDK_INT >= 26 && location.hasVerticalAccuracy()) location.verticalAccuracyMeters.toDouble() else null
  return NativePosition(
    latitude = location.latitude,
    longitude = location.longitude,
    altitude = if (location.hasAltitude()) location.altitude else null,
    accuracy = if (location.hasAccuracy()) location.accuracy.toDouble() else 0.0,
    altitudeAccuracy = verticalAccuracy,
    heading = if (location.hasBearing()) location.bearing.toDouble() else null,
    speed = if (location.hasSpeed()) location.speed.toDouble() else null,
    timestamp = location.time.toDouble(),
  )
}

/** The quality a fused-provider request asks for (Android 12+), from the accuracy level. */
private fun quality(accuracy: LocationAccuracy): Int =
  when (accuracy) {
    LocationAccuracy.HIGH, LocationAccuracy.BEST -> LocationRequest.QUALITY_HIGH_ACCURACY
    LocationAccuracy.BALANCED -> LocationRequest.QUALITY_BALANCED_POWER_ACCURACY
    LocationAccuracy.LOW, LocationAccuracy.LOWEST -> LocationRequest.QUALITY_LOW_POWER
  }

/**
 * A listener that implements every callback: below Android 11 they have no default bodies, so a
 * lambda listener crashes with AbstractMethodError when the user turns a provider off.
 */
private fun listener(onLocation: (Location) -> Unit, onDisabled: () -> Unit) =
  object : LocationListener {
    override fun onLocationChanged(location: Location) = onLocation(location)

    override fun onProviderEnabled(provider: String) {}

    override fun onProviderDisabled(provider: String) = onDisabled()

    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
  }

/**
 * The device location through the framework `LocationManager`, without Google Play Services. The
 * provider follows the accuracy asked for and what is enabled and allowed: the system's fused
 * provider on Android 12 and later, else GPS for `high` and `best` and the network provider for the
 * rest when it is on. Without fine location permission only the network provider is used.
 */
class HybridLocation : HybridLocationSpec(), AutoCloseable {
  private val main = Handler(Looper.getMainLooper())
  private val watches = ConcurrentHashMap<Double, LocationListener>()
  private var nextWatch = 0.0

  init {
    // Outside a runtime, as in a unit test, nothing closes it.
    runCatching { RuntimeResources.register(this) }
  }

  /** The runtime that made this object closed: the system stops sending its watches positions. */
  override fun close() {
    main.post {
      for (watch in watches.values) runCatching { manager.removeUpdates(watch) }
      watches.clear()
    }
  }

  private val context: Context
    get() = AndroidHost.context

  private val manager: LocationManager
    get() = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

  private fun allowed(permission: String) =
    context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  /** The provider to use, or a failure naming why there is none. */
  private fun provider(accuracy: LocationAccuracy): String {
    val fine = allowed(Manifest.permission.ACCESS_FINE_LOCATION)
    val coarse = allowed(Manifest.permission.ACCESS_COARSE_LOCATION)
    if (!fine && !coarse) throw LocationException("permission-denied", "Location access is not allowed.")
    val manager = manager
    if (Build.VERSION.SDK_INT >= 28 && !manager.isLocationEnabled)
      throw LocationException("unavailable", "Location services are turned off.")
    val enabled = { name: String -> runCatching { manager.isProviderEnabled(name) }.getOrDefault(false) }
    if (Build.VERSION.SDK_INT >= 31 && manager.hasProvider(LocationManager.FUSED_PROVIDER) && enabled(LocationManager.FUSED_PROVIDER))
      return LocationManager.FUSED_PROVIDER
    if (!fine) {
      if (enabled(LocationManager.NETWORK_PROVIDER)) return LocationManager.NETWORK_PROVIDER
      throw LocationException("unavailable", "Approximate location needs the network location provider, which is off.")
    }
    val precise = accuracy == LocationAccuracy.HIGH || accuracy == LocationAccuracy.BEST
    return when {
      precise && enabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
      enabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
      enabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
      else -> throw LocationException("unavailable", "No location provider is enabled.")
    }
  }

  @Suppress("MissingPermission")
  override fun lastKnown(): NativePosition? {
    val manager = manager
    val providers = runCatching { manager.getProviders(true) }.getOrDefault(emptyList())
    return providers
      .mapNotNull { name -> runCatching { manager.getLastKnownLocation(name) }.getOrNull() }
      .maxByOrNull { it.time }
      ?.let(::position)
  }

  @Suppress("MissingPermission", "DEPRECATION")
  override fun getCurrent(accuracy: LocationAccuracy, timeoutMs: Double): Promise<NativePosition> {
    val promise = Promise<NativePosition>()
    val settled = AtomicBoolean(false)
    val cancel = CancellationSignal()
    var listener: LocationListener? = null
    fun settle(result: Result<NativePosition>) {
      if (!settled.compareAndSet(false, true)) return
      listener?.let { manager.removeUpdates(it) }
      result.onSuccess { promise.resolve(it) }.onFailure { promise.reject(it) }
    }
    main.post {
      try {
        val provider = provider(accuracy)
        val answer = { location: Location? ->
          if (location != null) settle(Result.success(position(location)))
          else settle(Result.failure(LocationException("unavailable", "No position is available right now.")))
        }
        if (Build.VERSION.SDK_INT >= 31) {
          // Only a LocationRequest carries the accuracy; the name-only call asks for balanced power.
          val request = LocationRequest.Builder(0L).setQuality(quality(accuracy)).setDurationMillis(timeoutMs.toLong()).build()
          manager.getCurrentLocation(provider, request, cancel, context.mainExecutor) { answer(it) }
        } else if (Build.VERSION.SDK_INT >= 30) {
          manager.getCurrentLocation(provider, cancel, context.mainExecutor) { answer(it) }
        } else {
          val single =
            listener(
              onLocation = { answer(it) },
              onDisabled = { settle(Result.failure(LocationException("unavailable", "Location services are turned off."))) },
            )
          listener = single
          manager.requestLocationUpdates(provider, 0L, 0f, single, Looper.getMainLooper())
        }
        main.postDelayed({
          if (settled.get()) return@postDelayed
          cancel.cancel()
          settle(Result.failure(LocationException("timeout", "No position within ${timeoutMs.toLong()} ms.")))
        }, timeoutMs.toLong())
      } catch (error: Exception) {
        settle(Result.failure(error))
      }
    }
    return promise
  }

  @Suppress("MissingPermission")
  override fun watch(
    options: NativeWatchOptions,
    onPosition: Callback<(position: NativePosition) -> Unit>,
    onError: Callback<(message: String) -> Unit>,
  ): Double {
    val id = ++nextWatch
    main.post {
      try {
        val provider = provider(options.accuracy)
        val watch =
          listener(
            onLocation = { location -> onPosition.callAndForget(position(location)) },
            onDisabled = { onError.callAndForget("unavailable: Location services are turned off.") },
          )
        if (Build.VERSION.SDK_INT >= 31) {
          val request =
            LocationRequest.Builder(options.timeIntervalMs.toLong())
              .setQuality(quality(options.accuracy))
              .setMinUpdateDistanceMeters(options.distanceInterval.toFloat())
              .build()
          manager.requestLocationUpdates(provider, request, context.mainExecutor, watch)
        } else {
          manager.requestLocationUpdates(
            provider,
            options.timeIntervalMs.toLong(),
            options.distanceInterval.toFloat(),
            watch,
            Looper.getMainLooper(),
          )
        }
        watches[id] = watch
      } catch (error: Exception) {
        onError.callAndForget(error.message ?: error.javaClass.simpleName)
      }
    }
    return id
  }

  override fun clearWatch(id: Double) {
    main.post { watches.remove(id)?.let { manager.removeUpdates(it) } }
  }

  companion object : HybridLocationSpec.Companion {
    override fun constructor() = HybridLocation()
  }
}

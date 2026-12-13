package com.margelo.nitro.maps

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.MapView
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.maps.model.Marker
import com.google.android.gms.maps.model.MarkerOptions
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** The manifest entry the Google Maps SDK reads its key from; `flyck setup` writes it. */
const val API_KEY_META_DATA = "com.google.android.geo.API_KEY"

private inline fun report(call: () -> Unit) {
  try {
    call()
  } catch (error: Throwable) {
    android.util.Log.e("FlyckMaps", "A map callback threw.", error)
  }
}

/**
 * Why no map can show, as `code: message`, or null when one can. Checked before the SDK is touched:
 * without a key the Google Maps SDK throws when the map is created.
 */
internal fun unavailable(context: Context): String? {
  val metaData =
    runCatching {
        context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData
      }
      .getOrNull()
  val key = metaData?.getString(API_KEY_META_DATA)
  if (key.isNullOrBlank())
    return "configuration: No Google Maps API key. Set the @flyck/device/plugin \"maps\" option's androidApiKey, run flyck setup and rebuild the app."
  val services = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
  if (services != ConnectionResult.SUCCESS)
    return "unavailable: Google Play services are missing or out of date (${GoogleApiAvailability.getInstance().getErrorString(services)})."
  return null
}

private fun latLngBounds(region: NativeRegion): LatLngBounds {
  val halfLat = region.latitudeDelta / 2
  val halfLng = region.longitudeDelta.coerceAtMost(359.999999) / 2
  return LatLngBounds(
    LatLng((region.latitude - halfLat).coerceIn(-85.0, 85.0), region.longitude - halfLng),
    LatLng((region.latitude + halfLat).coerceIn(-85.0, 85.0), region.longitude + halfLng),
  )
}

private fun nativeRegion(map: GoogleMap): NativeRegion {
  val bounds = map.projection.visibleRegion.latLngBounds
  val center = bounds.center
  var lngDelta = bounds.northeast.longitude - bounds.southwest.longitude
  if (lngDelta < 0) lngDelta += 360
  return NativeRegion(center.latitude, center.longitude, bounds.northeast.latitude - bounds.southwest.latitude, lngDelta)
}

/**
 * The Google Maps SDK's map. The `MapView` follows the activity's lifecycle while the view is in a
 * window, as the SDK requires, and is destroyed with the view.
 */
class HybridFlyckMapView private constructor(
  private val shell: Shell,
  override val nativeState: ViewState,
) : HybridFlyckMapViewSpec(), NativeView, ViewOperations by nativeState, AutoCloseable {
  private val main = Handler(Looper.getMainLooper())
  private var mapView: MapView? = null
  private var map: GoogleMap? = null
  private var observedLifecycle: Lifecycle? = null
  private var regionApplied: NativeRegion? = null
  private val shownMarkers = mutableMapOf<Marker, String>()
  private var markersChanged = true
  private var errorReported = false
  private var permissionReported = false
  private var closed = false

  override var region: NativeRegion = NativeRegion(0.0, 0.0, 90.0, 90.0)
  override var markers: Array<NativeMarker> = emptyArray()
    set(value) {
      field = value
      markersChanged = true
    }
  override var mapType: MapType = MapType.STANDARD
  override var showsUserLocation: Boolean = false
  override var scrollEnabled: Boolean = true
  override var zoomEnabled: Boolean = true
  override var rotateEnabled: Boolean = true
  override var onReady: Callback<() -> Unit>? = null
  override var onError: Callback<(code: String, message: String) -> Unit>? = null
  override var onRegionChange: Callback<(region: NativeRegion) -> Unit>? = null
  override var onPress: Callback<(latitude: Double, longitude: Double) -> Unit>? = null
  override var onMarkerPress: Callback<(id: String) -> Unit>? = null

  private val lifecycle =
    object : DefaultLifecycleObserver {
      override fun onStart(owner: LifecycleOwner) {
        mapView?.onStart()
      }

      override fun onResume(owner: LifecycleOwner) {
        mapView?.onResume()
        // Access granted in Settings while the map waited.
        if (showsUserLocation) applySettings()
      }

      override fun onPause(owner: LifecycleOwner) {
        mapView?.onPause()
      }

      override fun onStop(owner: LifecycleOwner) {
        mapView?.onStop()
      }
    }

  init {
    nativeState.bind(this)
    RuntimeResources.register(this)
    shell.onAttached = { inWindow -> attach(inWindow) }
  }

  private fun fail(code: String, message: String) {
    report { onError?.callSync(code, message) }
  }

  private fun attach(inWindow: Boolean) {
    observedLifecycle?.let { previous ->
      previous.removeObserver(lifecycle)
      // Off-window maps stop drawing and following location; the observer restarts them on return.
      if (previous.currentState.isAtLeast(Lifecycle.State.RESUMED)) mapView?.onPause()
      if (previous.currentState.isAtLeast(Lifecycle.State.STARTED)) mapView?.onStop()
    }
    observedLifecycle = null
    if (!inWindow || closed) return
    if (mapView == null && !create()) return
    // Observed only while in a window, and always the current activity's.
    observedLifecycle = AndroidHost.activity.lifecycle.also { it.addObserver(lifecycle) }
  }

  /** Creates the map once the key and Play services are there; reports why not otherwise. */
  private fun create(): Boolean {
    val reason = unavailable(shell.context)
    if (reason != null) {
      if (!errorReported) {
        errorReported = true
        val code = reason.substringBefore(": ")
        fail(code, reason.substringAfter(": "))
      }
      return false
    }
    val view = MapView(shell.context)
    view.onCreate(Bundle())
    shell.addView(view)
    mapView = view
    view.getMapAsync { googleMap ->
      if (closed) return@getMapAsync
      map = googleMap
      googleMap.setOnCameraIdleListener {
        report { onRegionChange?.callSync(nativeRegion(googleMap)) }
      }
      googleMap.setOnMapClickListener { point -> report { onPress?.callSync(point.latitude, point.longitude) } }
      googleMap.setOnMarkerClickListener { marker ->
        shownMarkers[marker]?.let { id -> report { onMarkerPress?.callSync(id) } }
        false
      }
      googleMap.setOnMapLoadedCallback { report { onReady?.callSync() } }
      applySettings()
    }
    return true
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    applySettings()
  }

  @Suppress("MissingPermission")
  private fun applySettings() {
    val map = map ?: return
    map.mapType =
      when (mapType) {
        MapType.STANDARD -> GoogleMap.MAP_TYPE_NORMAL
        MapType.SATELLITE -> GoogleMap.MAP_TYPE_SATELLITE
        MapType.HYBRID -> GoogleMap.MAP_TYPE_HYBRID
      }
    map.uiSettings.isScrollGesturesEnabled = scrollEnabled
    map.uiSettings.isZoomGesturesEnabled = zoomEnabled
    map.uiSettings.isRotateGesturesEnabled = rotateEnabled
    if (showsUserLocation) {
      val context = shell.context
      val allowed =
        context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
          context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
      if (allowed) {
        map.isMyLocationEnabled = true
        permissionReported = false
      } else if (!permissionReported) {
        if (map.isMyLocationEnabled) map.isMyLocationEnabled = false
        // The SDK throws without access; it never prompts, and neither does this view.
        permissionReported = true
        fail("permission", "Location access isn't granted, so the map can't show the user. Ask with permissions.request(\"location\").")
      }
    } else if (map.isMyLocationEnabled) {
      map.isMyLocationEnabled = false
    }
    if (regionApplied != region) {
      val update = CameraUpdateFactory.newLatLngBounds(latLngBounds(region), 0)
      // newLatLngBounds needs a laid-out map; before that, move once it is.
      val apply = { if (regionApplied == null) map.moveCamera(update) else map.animateCamera(update) }
      if (shell.width > 0 && shell.height > 0) apply() else shell.post { runCatching(apply) }
      regionApplied = region
    }
    if (markersChanged) {
      markersChanged = false
      for (marker in shownMarkers.keys) marker.remove()
      shownMarkers.clear()
      for (marker in markers) {
        val options =
          MarkerOptions().position(LatLng(marker.latitude, marker.longitude)).title(marker.title).snippet(marker.subtitle)
        map.addMarker(options)?.let { shownMarkers[it] = marker.id }
      }
    }
  }

  override fun animateTo(region: NativeRegion, durationMs: Double) {
    main.post {
      val map = map ?: return@post
      val update = CameraUpdateFactory.newLatLngBounds(latLngBounds(region), 0)
      if (durationMs <= 0) map.moveCamera(update) else map.animateCamera(update, durationMs.toInt(), null)
    }
  }

  override fun close() {
    if (Looper.myLooper() != Looper.getMainLooper()) {
      main.post { close() }
      return
    }
    if (closed) return
    closed = true
    observedLifecycle?.removeObserver(lifecycle)
    observedLifecycle = null
    map?.let {
      it.setOnCameraIdleListener(null)
      it.setOnMapClickListener(null)
      it.setOnMarkerClickListener(null)
      runCatching { it.isMyLocationEnabled = false }
    }
    map = null
    mapView?.let {
      it.onPause()
      it.onStop()
      it.onDestroy()
      shell.removeView(it)
    }
    mapView = null
    shownMarkers.clear()
  }

  override fun dispose() {
    close()
    super.dispose()
  }

  /** The view Nitro lays out; the map fills it. */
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

  companion object : HybridFlyckMapViewSpec.Companion {
    override fun constructor(): HybridFlyckMapView {
      val shell = Shell(AndroidHost.context)
      return HybridFlyckMapView(shell, ViewState(shell))
    }
  }
}

/** On Android the provider is Google Maps, which needs a key and Play services. */
class HybridMaps : HybridMapsSpec() {
  override fun provider(): String = "google"

  override fun unavailableReason(): String? = unavailable(AndroidHost.context)

  companion object : HybridMapsSpec.Companion {
    override fun constructor() = HybridMaps()
  }
}

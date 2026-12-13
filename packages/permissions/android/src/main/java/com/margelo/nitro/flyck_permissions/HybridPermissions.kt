package com.margelo.nitro.flyck_permissions

import com.margelo.nitro.flyck.*

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost

class HybridPermissions : HybridPermissionsSpec() {
  override fun check(name: PermissionName): Promise<PermissionStatus> = Promise.async { status(AndroidHost.context, name) }

  override fun request(name: PermissionName): Promise<PermissionStatus> =
    Promise.async {
      val context = AndroidHost.context
      val current = status(context, name)
      if (current != PermissionStatus.UNDETERMINED && current != PermissionStatus.DENIED) return@async current
      when (name) {
        PermissionName.CAMERA -> PermissionRequests.ask(arrayOf(Manifest.permission.CAMERA))
        PermissionName.MICROPHONE -> PermissionRequests.ask(arrayOf(Manifest.permission.RECORD_AUDIO))
        PermissionName.CONTACTS -> PermissionRequests.ask(arrayOf(Manifest.permission.READ_CONTACTS))
        PermissionName.PHOTOS -> PermissionRequests.ask(photoPermissions())
        PermissionName.LOCATION -> PermissionRequests.ask(foregroundLocation)
        PermissionName.LOCATIONALWAYS -> {
          // Background location is asked after the foreground one, which Android 11 and later require.
          if (!allowed(context, Manifest.permission.ACCESS_FINE_LOCATION) && !allowed(context, Manifest.permission.ACCESS_COARSE_LOCATION)) {
            PermissionRequests.ask(foregroundLocation)
          }
          val foreground = status(context, PermissionName.LOCATION)
          if ((foreground == PermissionStatus.GRANTED || foreground == PermissionStatus.LIMITED) && Build.VERSION.SDK_INT >= 29) {
            PermissionRequests.ask(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION))
          }
        }
        PermissionName.BLUETOOTH -> PermissionRequests.ask(bluetoothPermissions())
        // Share the permission request coordinator with other native features.
        PermissionName.NOTIFICATIONS -> if (Build.VERSION.SDK_INT >= 33) { PermissionRequests.ask(arrayOf(Manifest.permission.POST_NOTIFICATIONS)) }
      }
      status(context, name)
    }

  override fun openSettings(): Promise<Unit> =
    Promise.async {
      val context = AndroidHost.context
      val intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

  /**
   * Bluetooth LE scanning and connecting: the nearby-devices permissions from Android 12, and precise
   * location before it, which the system requires for a scan to return results.
   */
  private fun bluetoothPermissions(): Array<String> =
    if (Build.VERSION.SDK_INT >= 31) arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)

  private val foregroundLocation = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

  /** The photo permissions by version: partial access from 14, images from 13, storage before. */
  private fun photoPermissions(): Array<String> =
    when {
      Build.VERSION.SDK_INT >= 34 ->
        arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
      Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES)
      else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
    }

  private fun allowed(context: Context, permission: String) =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

  /**
   * A permission that is not granted: `undetermined` before the app asked, `denied` while the
   * system would still show the prompt, and `blocked` once it would not. A dismissed prompt leaves
   * no rationale flag either, so `blocked` needs the mark `PermissionRequests` records when the
   * system really refused for good.
   */
  private fun notGranted(context: Context, permission: String): PermissionStatus {
    if (!PermissionRequests.wasRequested(context, permission)) return PermissionStatus.UNDETERMINED
    val rationale =
      try {
        ActivityCompat.shouldShowRequestPermissionRationale(AndroidHost.activity, permission)
      } catch (_: Throwable) {
        false
      }
    return if (!rationale && PermissionRequests.isBlocked(context, permission)) PermissionStatus.BLOCKED else PermissionStatus.DENIED
  }

  private fun status(context: Context, name: PermissionName): PermissionStatus =
    when (name) {
      PermissionName.CAMERA -> single(context, Manifest.permission.CAMERA)
      PermissionName.MICROPHONE -> single(context, Manifest.permission.RECORD_AUDIO)
      PermissionName.CONTACTS -> single(context, Manifest.permission.READ_CONTACTS)
      PermissionName.PHOTOS ->
        when {
          Build.VERSION.SDK_INT >= 34 ->
            when {
              allowed(context, Manifest.permission.READ_MEDIA_IMAGES) -> PermissionStatus.GRANTED
              allowed(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> PermissionStatus.LIMITED
              else -> notGranted(context, Manifest.permission.READ_MEDIA_IMAGES)
            }
          Build.VERSION.SDK_INT >= 33 -> single(context, Manifest.permission.READ_MEDIA_IMAGES)
          else -> single(context, Manifest.permission.READ_EXTERNAL_STORAGE)
        }
      PermissionName.LOCATION ->
        when {
          allowed(context, Manifest.permission.ACCESS_FINE_LOCATION) -> PermissionStatus.GRANTED
          // Approximate location only is partial access.
          allowed(context, Manifest.permission.ACCESS_COARSE_LOCATION) -> PermissionStatus.LIMITED
          else -> notGranted(context, Manifest.permission.ACCESS_FINE_LOCATION)
        }
      PermissionName.LOCATIONALWAYS -> {
        val foreground = status(context, PermissionName.LOCATION)
        when {
          Build.VERSION.SDK_INT < 29 -> foreground
          allowed(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION) -> PermissionStatus.GRANTED
          foreground != PermissionStatus.GRANTED && foreground != PermissionStatus.LIMITED -> foreground
          else -> notGranted(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
        }
      }
      PermissionName.BLUETOOTH -> {
        val needed = bluetoothPermissions()
        val missing = needed.firstOrNull { !allowed(context, it) }
        if (missing == null) PermissionStatus.GRANTED else notGranted(context, missing)
      }
      PermissionName.NOTIFICATIONS -> {
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        when {
          Build.VERSION.SDK_INT < 33 -> if (enabled) PermissionStatus.GRANTED else PermissionStatus.BLOCKED
          allowed(context, Manifest.permission.POST_NOTIFICATIONS) ->
            // Turned off for the app in Settings after it was granted.
            if (enabled) PermissionStatus.GRANTED else PermissionStatus.BLOCKED
          else -> notGranted(context, Manifest.permission.POST_NOTIFICATIONS)
        }
      }
    }

  private fun single(context: Context, permission: String): PermissionStatus =
    if (allowed(context, permission)) PermissionStatus.GRANTED else notGranted(context, permission)

  companion object : HybridPermissionsSpec.Companion {
    override fun constructor() = HybridPermissions()
  }
}

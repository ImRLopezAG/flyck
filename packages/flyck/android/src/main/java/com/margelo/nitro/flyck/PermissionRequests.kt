package com.margelo.nitro.flyck

import android.content.Context
import android.os.SystemClock
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.renderer.AndroidHost
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * Shows runtime permission prompts for the permissions and notifications modules. Android reports
 * a permission that was refused for good the same way as one never asked, so each ask is recorded
 * to tell them apart.
 */
object PermissionRequests {
  private const val PREFS = "flyck_permissions"
  private const val BLOCKED = "blocked:"
  private const val INSTANT_ANSWER_MS = 300L

  /** Whether the app has shown the prompt for `permission` before. */
  fun wasRequested(context: Context, permission: String): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(permission, false)

  /**
   * Whether the system refused `permission` for good at the last ask: either it answered without
   * showing a dialog, or the user denied a prompt that offered a rationale ("don't ask again").
   * A prompt the user only dismissed (back, tap outside) leaves it askable, so it is not blocked.
   */
  fun isBlocked(context: Context, permission: String): Boolean {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(BLOCKED + permission, false)) return false
    // Granted (or reset in Settings) since: forget the mark.
    if (ContextCompat.checkSelfPermission(context, permission) == android.content.pm.PackageManager.PERMISSION_GRANTED || rationale(permission)) {
      prefs.edit().remove(BLOCKED + permission).apply()
      return false
    }
    return true
  }

  private fun rationale(permission: String): Boolean =
    try {
      ActivityCompat.shouldShowRequestPermissionRationale(AndroidHost.activity, permission)
    } catch (_: Throwable) {
      false
    }

  /** Shows the system prompt for `permissions` together and resolves to what each answer was. */
  suspend fun ask(permissions: Array<String>): Map<String, Boolean> {
    val context = AndroidHost.context
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().apply {
      for (permission in permissions) putBoolean(permission, true)
    }.apply()
    val before = withContext(Dispatchers.Main) { permissions.associateWith { rationale(it) } }
    val started = SystemClock.elapsedRealtime()
    val answers: Map<String, Boolean> = withContext(Dispatchers.Main) {
      suspendCancellableCoroutine { continuation ->
        val registry = AndroidHost.activity.activityResultRegistry
        val key = "flyck.permissions.${UUID.randomUUID()}"
        var launcher: androidx.activity.result.ActivityResultLauncher<Array<String>>? = null
        launcher =
          registry.register(key, ActivityResultContracts.RequestMultiplePermissions()) { answers ->
            launcher?.unregister()
            continuation.resume(answers)
          }
        launcher.launch(permissions)
        continuation.invokeOnCancellation { launcher.unregister() }
      }
    }
    // No dialog can be answered this fast: the system denied without showing one.
    val instant = SystemClock.elapsedRealtime() - started < INSTANT_ANSWER_MS
    withContext(Dispatchers.Main) {
      val edit = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      for (permission in permissions) {
        val granted = answers[permission] == true
        val blocked = !granted && !rationale(permission) && (instant || before[permission] == true)
        if (blocked) edit.putBoolean(BLOCKED + permission, true) else edit.remove(BLOCKED + permission)
      }
      edit.apply()
    }
    return answers
  }
}

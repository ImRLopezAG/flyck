package com.margelo.nitro.nitrorouter

import android.content.Context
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
  private const val PREFS = "nitro_router_permissions"

  /** Whether the app has shown the prompt for `permission` before. */
  fun wasRequested(context: Context, permission: String): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(permission, false)

  /** Shows the system prompt for `permissions` together and resolves to what each answer was. */
  suspend fun ask(permissions: Array<String>): Map<String, Boolean> {
    val context = AndroidHost.context
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().apply {
      for (permission in permissions) putBoolean(permission, true)
    }.apply()
    return withContext(Dispatchers.Main) {
      suspendCancellableCoroutine { continuation ->
        val registry = AndroidHost.activity.activityResultRegistry
        val key = "nitro-router.permissions.${UUID.randomUUID()}"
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
  }
}

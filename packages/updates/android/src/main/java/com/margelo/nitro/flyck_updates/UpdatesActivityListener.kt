package com.margelo.nitro.flyck_updates

import android.os.Bundle
import android.util.Log
import com.margelo.nitro.flyck.FlyckActivity
import com.margelo.nitro.flyck.FlyckActivityListener
import com.margelo.nitro.flyck.PatchedNitroUi
import java.io.File

/**
 * Hands Nitro UI the bundle to run on every Release start and reload: the pending or current
 * update when one verifies, else the APK's bundle. It registers in `onCreate`, before Nitro UI
 * starts JavaScript. Debug builds load JavaScript from the dev server, which never asks.
 */
class UpdatesActivityListener : FlyckActivityListener {
  override fun onCreate(activity: FlyckActivity, savedInstanceState: Bundle?) {
    PatchedNitroUi.setBundleProvider(
      provider = { context ->
        val choice = UpdatesStore.get(context).chooseLaunch()
        choice.rolledBackFrom?.let { Log.w(TAG, "Rolled back update $it: it did not mark itself healthy.") }
        choice.path
      },
      loadFailed = { path, error ->
        Log.e(TAG, "Update bundle $path threw while loading.", error)
        File(path).parentFile?.name?.let { UpdatesStore.get(activity.applicationContext).launchFailed(it) }
      },
    )
  }

  private companion object {
    const val TAG = "FlyckUpdates"
  }
}

package com.margelo.nitro.nitrorouter

import android.content.Intent
import android.os.Bundle
import com.margelo.nitroui.runtime.NitroActivity

/**
 * The activity of a nitro-router app: Nitro UI's, plus the URLs the app is opened with. Adopt
 * it by making the app's `MainActivity` extend it.
 */
open class NitroRouterActivity : NitroActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Recorded before the app starts, so the router's first load can start at it. A recreated
    // activity keeps its launch intent, which was already handed over.
    if (savedInstanceState == null) forward(intent)
    super.onCreate(savedInstanceState)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    forward(intent)
  }

  private fun forward(intent: Intent?) {
    if (intent?.action != Intent.ACTION_VIEW) return
    val url = intent.dataString ?: return
    IncomingUrlStore.receive(url)
  }
}

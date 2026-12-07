package com.margelo.nitro.flyck_spotlight

import android.content.Intent
import com.margelo.nitro.flyck.FlyckActivity
import com.margelo.nitro.flyck.FlyckActivityListener
import com.margelo.nitro.flyck.IncomingSource
import com.margelo.nitro.flyck.IncomingUrlStore

/**
 * Opens an indexed page. Only an intent this app built, carrying the install's secret, opens one,
 * and only as an app path, so no other app can route through it.
 */
class SearchIndexActivityListener : FlyckActivityListener {
  override fun onIntent(activity: FlyckActivity, intent: Intent): Boolean {
    if (intent.action != FlyckActivity.SEARCH_ACTION) return false
    val href = intent.getStringExtra(FlyckActivity.HREF_EXTRA) ?: return true
    if (activity.fromThisApp(intent) && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\")) {
      IncomingUrlStore.receive(activity.windowId, href, IncomingSource.SEARCH)
    }
    return true
  }
}

package com.margelo.nitro.nitrorouter

import android.content.Intent
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.margelo.nitro.renderer.AndroidHost

class HybridRouterActivity : HybridRouterActivitySpec() {
  override fun setShortcuts(shortcuts: Array<AppShortcut>) {
    val context = AndroidHost.context
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return
    val items =
      shortcuts.map { shortcut ->
        val intent =
          Intent(NitroRouterActivity.SHORTCUT_ACTION)
            .setComponent(launch)
            .putExtra(NitroRouterActivity.SHORTCUT_HREF, shortcut.href)
        val builder =
          ShortcutInfoCompat.Builder(context, shortcut.id).setShortLabel(shortcut.title).setIntent(intent)
        shortcut.subtitle?.let { builder.setLongLabel(it) }
        val icon = shortcut.icon?.let { context.resources.getIdentifier(it, "drawable", context.packageName) }
        if (icon != null && icon != 0) builder.setIcon(IconCompat.createWithResource(context, icon))
        builder.build()
      }
    ShortcutManagerCompat.setDynamicShortcuts(context, items)
  }

  /** Android has no Handoff or activity index; nothing is published. */
  override fun setUserActivity(windowId: String, options: UserActivityOptions?) = Unit

  companion object : HybridRouterActivitySpec.Companion {
    override fun constructor() = HybridRouterActivity()
  }
}

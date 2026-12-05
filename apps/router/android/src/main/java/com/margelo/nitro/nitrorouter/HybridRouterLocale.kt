package com.margelo.nitro.nitrorouter

import android.app.LocaleManager
import android.content.Context
import android.os.Build
import android.os.LocaleList
import com.margelo.nitro.renderer.AndroidHost

/**
 * The per-app language: `LocaleManager` on Android 13+, which the system's per-app language
 * setting writes too, and app storage on older Android. The system's languages follow it.
 */
class HybridRouterLocale : HybridRouterLocaleSpec() {
  override fun languages(): Array<String> {
    val context = AndroidHost.context
    val chosen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.getSystemService(LocaleManager::class.java).applicationLocales.toLanguageTags()
    } else {
      preferences(context).getString(LANGUAGE_KEY, null) ?: ""
    }
    val system = LocaleList.getDefault().toLanguageTags()
    return (chosen.split(",") + system.split(",")).filter { it.isNotEmpty() }.distinct().toTypedArray()
  }

  override fun setLanguage(tag: String) {
    val context = AndroidHost.context
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(tag)
    } else {
      preferences(context).edit().putString(LANGUAGE_KEY, tag).apply()
    }
  }

  private fun preferences(context: Context) = context.getSharedPreferences("nitro-router", Context.MODE_PRIVATE)

  companion object : HybridRouterLocaleSpec.Companion {
    private const val LANGUAGE_KEY = "locale"
    override fun constructor() = HybridRouterLocale()
  }
}

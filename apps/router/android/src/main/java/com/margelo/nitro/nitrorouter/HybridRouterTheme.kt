package com.margelo.nitro.nitrorouter

import android.content.Context
import android.content.res.Configuration
import android.util.TypedValue
import android.view.ContextThemeWrapper
import com.google.android.material.color.DynamicColors
import com.margelo.nitro.renderer.AndroidHost

/**
 * Resolves Material colour roles by name for the theme, from the system's dynamic palette when
 * asked, and keeps the colour scheme choice.
 */
class HybridRouterTheme : HybridRouterThemeSpec() {
  override fun systemColors(names: Array<String>, dark: Boolean, dynamic: Boolean): DoubleArray {
    val context = themedContext(AndroidHost.context, dark, dynamic)
    val value = TypedValue()
    return DoubleArray(names.size) { index ->
      val name = names[index]
      // Material roles are theme attributes named `color` plus the role, such as `colorPrimary`.
      val attribute = if (name.isEmpty()) 0 else
        context.resources.getIdentifier("color" + name.replaceFirstChar { it.uppercase() }, "attr", context.packageName)
      if (attribute == 0 || !context.theme.resolveAttribute(attribute, value, true)) return@DoubleArray -1.0
      val argb = if (value.resourceId != 0) context.getColor(value.resourceId) else value.data
      // ARGB to the 0xRRGGBBAA number JavaScript uses.
      ((argb.toLong() shl 8 and 0xFFFFFF00L) or (argb.toLong() ushr 24 and 0xFFL)).toDouble()
    }
  }

  private fun themedContext(base: Context, dark: Boolean, dynamic: Boolean): Context {
    val configuration = Configuration(base.resources.configuration)
    configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
      (if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO)
    val scheme = ContextThemeWrapper(
      base.createConfigurationContext(configuration),
      com.google.android.material.R.style.Theme_Material3_DayNight_NoActionBar,
    )
    return if (dynamic) DynamicColors.wrapContextIfAvailable(scheme) else scheme
  }

  private fun preferences() = AndroidHost.context.getSharedPreferences("nitro-router", Context.MODE_PRIVATE)

  override fun storedColorScheme(): String = preferences().getString(SCHEME_KEY, null) ?: "system"

  override fun storeColorScheme(scheme: String) {
    preferences().edit().putString(SCHEME_KEY, scheme).apply()
  }

  companion object : HybridRouterThemeSpec.Companion {
    private const val SCHEME_KEY = "colorScheme"
    override fun constructor() = HybridRouterTheme()
  }
}

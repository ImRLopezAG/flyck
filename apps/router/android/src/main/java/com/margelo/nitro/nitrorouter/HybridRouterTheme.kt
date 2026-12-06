package com.margelo.nitro.nitrorouter

import android.content.Context
import android.util.TypedValue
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

  private var appliedDark: Boolean? = null

  override fun applyControlTheme(primary: Double, dynamic: Boolean, dark: Boolean): DoubleArray {
    ControlTheme.seed = if (primary < 0) null else com.margelo.nitro.renderer.ViewState.colorToArgb(primary)
    // framework-bars — begin
    // Without a dynamic palette (before Android 12) the theme's fallback seed, sent as `primary`, applies.
    ControlTheme.dynamic = dynamic && DynamicColors.isDynamicColorAvailable()
    // The navigation bars read the same seed, so the top bar, the tab bar and the controls show one palette.
    // With dynamic colour the bars take the wallpaper's roles, as the screen's own colours do.
    com.margelo.nitro.renderer.MaterialSeed.set(if (ControlTheme.dynamic) null else ControlTheme.seed, ControlTheme.dynamic)
    // framework-bars — end
    // Light bars get dark icons and dark bars light ones, whatever the app's own night theme says.
    runCatching { AndroidHost.activity }.getOrNull()?.let { activity ->
      activity.runOnUiThread {
        val window = activity.window
        val controller = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
      }
    }
    ControlTheme.dark = dark
    if (appliedDark != null && appliedDark != dark) ControlTheme.schemeChanged()
    appliedDark = dark
    ControlTheme.applied = dark
    SchemeSwitchHold.schemeApplied(dark)
    val context = withControlPalette(schemeOverride(AndroidHost.context, dark))
    val roles = intArrayOf(
      com.google.android.material.R.attr.colorSurface,
      com.google.android.material.R.attr.colorSurfaceContainer,
      com.google.android.material.R.attr.colorOnSurface,
      com.google.android.material.R.attr.colorOnSurfaceVariant,
      androidx.appcompat.R.attr.colorPrimary,
      com.google.android.material.R.attr.colorOutlineVariant,
      com.google.android.material.R.attr.colorSurfaceContainerHigh,
    )
    return DoubleArray(roles.size) { index ->
      val argb = themeColor(context, roles[index])
      ((argb.toLong() shl 8 and 0xFFFFFF00L) or (argb.toLong() ushr 24 and 0xFFL)).toDouble()
    }
  }

  /**
   * Material's theme in the light or dark scheme: the wallpaper's palette with `dynamic`, else the
   * palette seeded from the app theme's primary once JavaScript has set it, so theme roles such as
   * `surface` match the controls.
   */
  private fun themedContext(base: Context, dark: Boolean, dynamic: Boolean): Context {
    val scheme = schemeOverride(base, dark)
    val seed = ControlTheme.seed
    return when {
      dynamic && DynamicColors.isDynamicColorAvailable() -> DynamicColors.wrapContextIfAvailable(scheme)
      seed != null -> DynamicColors.wrapContextIfAvailable(
        scheme, com.google.android.material.color.DynamicColorsOptions.Builder().setContentBasedSource(seed).build(),
      )
      else -> scheme
    }
  }

  private fun preferences() = AndroidHost.context.getSharedPreferences("nitro-router", Context.MODE_PRIVATE)

  override fun storedColorScheme(): String = preferences().getString(SCHEME_KEY, null) ?: "system"

  override fun storeColorScheme(scheme: String) {
    preferences().edit().putString(SCHEME_KEY, scheme).apply()
  }

  companion object : HybridRouterThemeSpec.Companion {
    private const val SCHEME_KEY = "colorScheme"
    override fun constructor(): HybridRouterTheme {
      SchemeSwitchHold.install()
      return HybridRouterTheme()
    }
  }
}

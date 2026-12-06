package com.margelo.nitro.nitrorouter

import android.content.Context
import android.content.res.Configuration
import android.util.TypedValue
import android.view.ContextThemeWrapper
import android.view.View
import com.google.android.material.color.DynamicColors
import com.google.android.material.color.DynamicColorsOptions
import com.margelo.nitro.renderer.AndroidHost

/**
 * The palette native controls take: the app theme's primary as the seed of a Material scheme, or
 * the wallpaper's scheme with `dynamic`. Set from JavaScript whenever the theme changes.
 */
internal object ControlTheme {
  @Volatile var seed: Int? = null
  @Volatile var dynamic: Boolean = false
}

/** Material's theme over `base` when its own theme has no Material 3 colour roles. */
private fun withMaterial3(base: Context): Context {
  val probe = TypedValue()
  val hasRoles = base.theme.resolveAttribute(com.google.android.material.R.attr.colorPrimaryContainer, probe, true)
  return if (hasRoles) base else ContextThemeWrapper(base, com.google.android.material.R.style.Theme_Material3_DayNight)
}

/** `base` with the app's palette: the dynamic one, one seeded from the theme's primary, or as it is. */
internal fun withControlPalette(base: Context): Context {
  val material = withMaterial3(base)
  val seed = ControlTheme.seed
  return when {
    ControlTheme.dynamic -> DynamicColors.wrapContextIfAvailable(material)
    seed != null -> DynamicColors.wrapContextIfAvailable(material, DynamicColorsOptions.Builder().setContentBasedSource(seed).build())
    else -> material
  }
}

/** The context whose configuration says which colour scheme `view` shows now. */
private fun schemeContext(view: View?): Context = when {
  view != null && view.isAttachedToWindow -> view.rootView.context
  else -> AndroidHost.context
}

/**
 * The themed context every control, dialog, picker, sheet and menu is built from: the Activity's
 * theme, Material 3 under it when it lacks the roles, and the app's palette over it. A view keeps
 * the theme it was built with, so restyles after a light/dark switch pass the view to resolve the
 * scheme it shows now.
 */
internal fun controlContext(view: View? = null): Context = withControlPalette(schemeContext(view))

/** The Activity with the app's palette, for dialogs, sheets and pickers. */
internal fun dialogContext(): Context = withControlPalette(AndroidHost.activity)

/** A colour role of `context`'s theme, such as `colorPrimary`, or `fallback` when it has none. */
internal fun themeColor(context: Context, attribute: Int, fallback: Int = android.graphics.Color.BLACK): Int {
  val typed = TypedValue()
  if (!context.theme.resolveAttribute(attribute, typed, true)) return fallback
  return if (typed.resourceId != 0) context.getColor(typed.resourceId) else typed.data
}

/** `base` in the light or dark scheme, whatever the configuration says. */
internal fun schemeOverride(base: Context, dark: Boolean): Context {
  val configuration = Configuration(base.resources.configuration)
  configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
    (if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO)
  return ContextThemeWrapper(base.createConfigurationContext(configuration), com.google.android.material.R.style.Theme_Material3_DayNight_NoActionBar)
}

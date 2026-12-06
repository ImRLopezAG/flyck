package com.margelo.nitro.nitrorouter

import android.content.Context
import android.content.res.Configuration
import android.util.TypedValue
import android.view.ContextThemeWrapper
import android.view.View
import com.google.android.material.color.DynamicColors
import com.margelo.nitro.renderer.AndroidHost

/**
 * The palette native controls take: the app theme's primary as the seed of a Material scheme, or
 * the wallpaper's scheme with `dynamic`. Set from JavaScript whenever the theme changes.
 */
internal object ControlTheme {
  @Volatile var seed: Int? = null
  @Volatile var dynamic: Boolean = false
}

/**
 * Material 3's theme over `base`. The Activity's own theme can define some colour roles without
 * being a Material theme, so the components' own attributes always come from Material 3.
 */
private fun withMaterial3(base: Context): Context =
  ContextThemeWrapper(base, com.google.android.material.R.style.Theme_Material3_DayNight)

/**
 * Whether the controls show the app's palette: a seed is computed on every Android version, and
 * the wallpaper's palette needs Android 12 or later.
 */
internal val paletteApplied: Boolean
  get() = ControlTheme.seed != null || (ControlTheme.dynamic && DynamicColors.isDynamicColorAvailable())

/**
 * A colour role of the Material scheme seeded from the theme's primary, in the scheme `context`
 * shows, or null without a seed or for a role it does not compute. Material's own seeded context
 * replaces the app's resources and breaks inflating its text fields, so the roles the controls
 * read are computed here instead.
 */
private fun seededRole(context: Context, attribute: Int): Int? {
  val seed = ControlTheme.seed ?: return null
  if (ControlTheme.dynamic) return null
  val colors = com.google.android.material.color.utilities.MaterialDynamicColors()
  val role = when (attribute) {
    androidx.appcompat.R.attr.colorPrimary -> colors.primary()
    com.google.android.material.R.attr.colorOnPrimary -> colors.onPrimary()
    com.google.android.material.R.attr.colorSecondaryContainer -> colors.secondaryContainer()
    com.google.android.material.R.attr.colorOnSecondaryContainer -> colors.onSecondaryContainer()
    androidx.appcompat.R.attr.colorError -> colors.error()
    com.google.android.material.R.attr.colorOnError -> colors.onError()
    com.google.android.material.R.attr.colorErrorContainer -> colors.errorContainer()
    com.google.android.material.R.attr.colorOnErrorContainer -> colors.onErrorContainer()
    com.google.android.material.R.attr.colorSurface -> colors.surface()
    com.google.android.material.R.attr.colorSurfaceContainer -> colors.surfaceContainer()
    com.google.android.material.R.attr.colorSurfaceContainerHigh -> colors.surfaceContainerHigh()
    com.google.android.material.R.attr.colorOnSurface -> colors.onSurface()
    com.google.android.material.R.attr.colorOnSurfaceVariant -> colors.onSurfaceVariant()
    com.google.android.material.R.attr.colorOutline -> colors.outline()
    com.google.android.material.R.attr.colorOutlineVariant -> colors.outlineVariant()
    else -> return null
  }
  val dark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
  val scheme = com.google.android.material.color.utilities.SchemeContent(
    com.google.android.material.color.utilities.Hct.fromInt(seed), dark, 0.0,
  )
  return role.getArgb(scheme)
}

/** `base` with the app's palette: the dynamic one, one seeded from the theme's primary, or as it is. */
internal fun withControlPalette(base: Context): Context {
  val material = withMaterial3(base)
  val seed = ControlTheme.seed
  return when {
    ControlTheme.dynamic -> DynamicColors.wrapContextIfAvailable(material)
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
  seededRole(context, attribute)?.let { return it }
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

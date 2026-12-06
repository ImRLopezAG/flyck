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

  /** The scheme the theme shows, once it has applied one; it wins over a window's configuration. */
  @Volatile var dark: Boolean? = null

  /** The scheme JavaScript last applied, across theme objects; null until it applies one. */
  @Volatile var applied: Boolean? = null

  /**
   * Restyles of the controls in a window now. The view itself holds its restyle (through its
   * attach listener), and this map holds both weakly: a restyle captures its control, which holds
   * the view, so a strong value would keep every control that ever showed alive. A control joins
   * when it attaches and leaves when it detaches; one that comes back in another scheme restyles
   * on attach.
   */
  private val restyles = java.util.WeakHashMap<View, java.lang.ref.WeakReference<() -> Unit>>()

  fun attached(view: View, restyle: () -> Unit) { restyles[view] = java.lang.ref.WeakReference(restyle) }
  fun detached(view: View) { restyles.remove(view) }

  /** How many controls a scheme change restyles now; stays at what is on screen. */
  val registered: Int get() = restyles.size

  /** Restyles every live control, on the main thread, after the theme changed scheme or palette. */
  fun schemeChanged() {
    android.os.Handler(android.os.Looper.getMainLooper()).post {
      val live = restyles.values.mapNotNull { it.get() }
      android.util.Log.d("NitroRouter", "scheme changed: restyling ${live.size} controls")
      for (restyle in live) restyle()
    }
  }
}

/**
 * Material 3's theme over `base`. The Activity's own theme can define some colour roles without
 * being a Material theme, so the components' own attributes always come from Material 3.
 */
private fun withMaterial3(base: Context): Context =
  if (hasGeneratedPalette(base)) base
  else ContextThemeWrapper(base, com.google.android.material.R.style.Theme_Material3_DayNight)

/**
 * Whether `context`'s theme is already the Material 3 theme `nitro-router setup` generates from the
 * theme's primary: its `colorPrimary` is the generated colour resource. Laying stock Material 3 over
 * it would turn the pickers and dialogs that read the theme back to the baseline palette.
 */
private fun hasGeneratedPalette(context: Context): Boolean {
  val generated = context.resources.getIdentifier("nitro_router_md_primary", "color", context.packageName)
  if (generated == 0) return false
  val typed = TypedValue()
  return context.theme.resolveAttribute(androidx.appcompat.R.attr.colorPrimary, typed, true) && typed.resourceId == generated
}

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
    com.google.android.material.R.attr.colorSurfaceContainerLow -> colors.surfaceContainerLow()
    com.google.android.material.R.attr.colorSurfaceContainerHigh -> colors.surfaceContainerHigh()
    com.google.android.material.R.attr.colorOnSurface -> colors.onSurface()
    com.google.android.material.R.attr.colorOnSurfaceVariant -> colors.onSurfaceVariant()
    com.google.android.material.R.attr.colorOutline -> colors.outline()
    com.google.android.material.R.attr.colorOutlineVariant -> colors.outlineVariant()
    com.google.android.material.R.attr.colorPrimaryContainer -> colors.primaryContainer()
    com.google.android.material.R.attr.colorOnPrimaryContainer -> colors.onPrimaryContainer()
    com.google.android.material.R.attr.colorSurfaceInverse -> colors.inverseSurface()
    com.google.android.material.R.attr.colorOnSurfaceInverse -> colors.inverseOnSurface()
    com.google.android.material.R.attr.colorPrimaryInverse -> colors.inversePrimary()
    else -> return null
  }
  val dark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
  val scheme = com.google.android.material.color.utilities.SchemeContent(
    com.google.android.material.color.utilities.Hct.fromInt(seed), dark, 0.0,
  )
  return role.getArgb(scheme)
}

/**
 * A seeded role, or null when Material's colour utilities fail. They are a restricted API of the
 * Material version this was built against (1.14.0), so a change in a later release falls back to
 * the theme's own colour instead of crashing.
 */
private fun seededRoleOrNull(context: Context, attribute: Int): Int? =
  runCatching { seededRole(context, attribute) }.getOrNull()

/**
 * `base` under Material 3, with the wallpaper's palette when the theme asks for dynamic colour. A
 * palette seeded from the theme's primary is applied role by role through `themeColor`.
 */
internal fun withControlPalette(base: Context): Context {
  val material = withMaterial3(base)
  return when {
    ControlTheme.dynamic -> DynamicColors.wrapContextIfAvailable(material)
    else -> material
  }
}

/** The context whose configuration says which colour scheme `view` shows now. */
internal fun schemeContext(view: View?): Context = when {
  view != null && view.isAttachedToWindow -> view.rootView.context
  // The Activity follows the app's chosen scheme; the Application keeps the system's, so a control
  // built before it attaches would take the wrong palette when the app forces light or dark.
  else -> runCatching { AndroidHost.activity }.getOrNull() ?: AndroidHost.context
}

/**
 * The themed context every control, dialog, picker, sheet and menu is built from: the Activity's
 * theme, Material 3 under it when it lacks the roles, and the app's palette over it. A view keeps
 * the theme it was built with, so restyles after a light/dark switch pass the view to resolve the
 * scheme it shows now.
 */
internal fun controlContext(view: View? = null): Context = withControlPalette(shownScheme(schemeContext(view)))

private val schemeContexts = java.util.WeakHashMap<Context, Pair<Boolean, Context>>()

/**
 * `base` in the scheme the theme shows. An app that forces light or dark can leave a window's
 * configuration, and the wallpaper palette read from it, on the system's scheme.
 */
private fun shownScheme(base: Context): Context {
  // Following the system, the window's own configuration is the scheme shown, and it is already
  // the new one when a light/dark switch moves the controls into the recreated Activity, before the
  // theme has reported it.
  if (!appForcesScheme()) return base
  val dark = ControlTheme.dark ?: return base
  schemeContexts[base]?.let { (cachedDark, context) -> if (cachedDark == dark) return context }
  return schemeOverride(base, dark).also { schemeContexts[base] = dark to it }
}

/** Whether the app shows light or dark whatever the system's scheme. */
private fun appForcesScheme(): Boolean = when (androidx.appcompat.app.AppCompatDelegate.getDefaultNightMode()) {
  androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES, androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO -> true
  else -> false
}

/** The Activity with the app's palette, for dialogs, sheets and pickers. */
internal fun dialogContext(): Context = withControlPalette(AndroidHost.activity)

/** A colour role of `context`'s theme, such as `colorPrimary`, or `fallback` when it has none. */
internal fun themeColor(context: Context, attribute: Int, fallback: Int = android.graphics.Color.BLACK): Int {
  seededRoleOrNull(context, attribute)?.let { return it }
  val typed = TypedValue()
  if (!context.theme.resolveAttribute(attribute, typed, true)) return fallback
  return if (typed.resourceId != 0) context.getColor(typed.resourceId) else typed.data
}

/** `base` in the light or dark scheme, whatever the configuration says. */
internal fun schemeOverride(base: Context, dark: Boolean): Context {
  val configuration = Configuration(base.resources.configuration)
  configuration.uiMode = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
    (if (dark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO)
  val scheme = base.createConfigurationContext(configuration)
  // A configuration context has no theme of its own, so the generated palette comes from the app theme.
  if (hasGeneratedPalette(base)) return ContextThemeWrapper(scheme, base.applicationInfo.theme)
  return ContextThemeWrapper(scheme, com.google.android.material.R.style.Theme_Material3_DayNight_NoActionBar)
}

/** Gives a bottom sheet dialog's surface the palette's sheet colour, once it is showing. */
internal fun tintSheet(sheet: com.google.android.material.bottomsheet.BottomSheetDialog) {
  val surface = themeColor(sheet.context, com.google.android.material.R.attr.colorSurfaceContainerLow)
  sheet.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)?.backgroundTintList =
    android.content.res.ColorStateList.valueOf(surface)
}

package com.margelo.nitro.flyck

import android.content.Context
import android.util.Log
import com.margelo.nitroui.runtime.JSRuntime
import java.lang.reflect.Method

/**
 * Nitro UI behaviour that stock 0.4.0 lacks, reached by reflection so Flyck compiles and runs on
 * stock Nitro UI. Each feature probes once; when it is missing, it logs one warning naming what it
 * needs and does nothing. The only place Flyck names these classes; a test keeps it that way.
 */
object PatchedNitroUi {
  private const val TAG = "flyck"
  private const val PR = "https://github.com/margelo/nitro-ui/pull/"

  private class Probe(val instance: Any, val type: Class<*>) {
    fun method(name: String, vararg parameters: Class<*>): Method? =
      runCatching { type.getMethod(name, *parameters) }.getOrNull()
  }

  private val warned = HashSet<String>()

  private fun warnOnce(id: String, needs: String) {
    synchronized(warned) { if (!warned.add(id)) return }
    Log.w(TAG, "flyck: $id needs $needs. It does nothing on the installed Nitro UI.")
  }

  /**
   * Runs one reflective call. A member that throws (or a stripped one) logs the one warning and
   * gives null, so a call never throws into the caller.
   */
  private inline fun <T> reflect(id: String, call: () -> T): T? =
    try {
      call()
    } catch (error: Throwable) {
      synchronized(warned) { if (!warned.add("$id-call")) return null }
      Log.w(TAG, "flyck: $id failed on the installed Nitro UI and does nothing: $error")
      null
    }

  private fun probe(className: String): Probe? =
    runCatching {
      val type = Class.forName(className)
      Probe(type.getField("INSTANCE").get(null)!!, type)
    }.getOrNull()

  // androidBackgroundJs — the process-owned runtime that runs JavaScript with no Activity.
  private val host by lazy { probe("com.margelo.nitroui.runtime.NitroRuntimeHost") }
  private val hostObtain by lazy { host?.method("obtain", Context::class.java, String::class.java) }
  private val hostRuntime by lazy { host?.method("getRuntime") }
  private val hostRetain by lazy { host?.method("retain") }
  private val hostRelease by lazy { host?.method("release") }

  private fun backgroundJsMissing() =
    warnOnce(
      "androidBackgroundJs",
      "a nitro-ui-runtime release with the process-owned runtime (none yet, 0.4.0 lacks it; no upstream PR yet)",
    )

  /** Whether JavaScript can run with no Activity. */
  val hasBackgroundJs: Boolean
    get() = hostObtain != null && hostRetain != null && hostRelease != null && hostRuntime != null

  /**
   * The process's running runtime, started headless when none runs. Null when none can run,
   * including on stock Nitro UI, which runs JavaScript only inside its Activity. Main Looper only.
   */
  fun obtainRuntime(context: Context): JSRuntime? {
    val obtain = hostObtain
    if (obtain == null || !hasBackgroundJs) {
      backgroundJsMissing()
      return null
    }
    return reflect("androidBackgroundJs") { obtain.invoke(host!!.instance, context, "main.js") as JSRuntime? }
  }

  /** The process's running runtime, or null when none runs or stock Nitro UI can't say. */
  fun runningRuntime(): JSRuntime? = hostRuntime?.let { reflect("androidBackgroundJs") { it.invoke(host!!.instance) as JSRuntime? } }

  /**
   * Resumes the process's runtime, which its finished Activity paused, so held work runs its
   * timers and callbacks. `JSRuntime.setActive` is internal to Nitro UI, so Kotlin compiles it as
   * `setActive$<module>`, a suffix that depends on how the app's build names Nitro UI's module;
   * it is found by that prefix, and the consumer rules keep `setActive*`. Main Looper only.
   */
  fun activateRuntime() {
    val runtime = runningRuntime() ?: return
    val setActive =
      JSRuntime::class.java.declaredMethods.firstOrNull {
        it.name.startsWith("setActive") && !it.name.contains("Native") &&
          it.parameterTypes.contentEquals(arrayOf(Boolean::class.javaPrimitiveType))
      }
    if (setActive == null) {
      Log.w(TAG, "flyck: the installed Nitro UI's JSRuntime has no setActive; held work may wait.")
      return
    }
    reflect("androidBackgroundJs") {
      setActive.isAccessible = true
      setActive.invoke(runtime, true)
    }
  }

  /** Keeps the runtime running after its Activity finishes, until [releaseRuntime]. Main Looper only. */
  fun retainRuntime() {
    val retain = hostRetain ?: return backgroundJsMissing()
    reflect("androidBackgroundJs") { retain.invoke(host!!.instance) }
  }

  /** Ends one [retainRuntime]. Main Looper only. */
  fun releaseRuntime() {
    val release = hostRelease ?: return
    reflect("androidBackgroundJs") { release.invoke(host!!.instance) }
  }

  // materialLook — the seed Nitro UI's navigation bars colour themselves from.
  private val seed by lazy { probe("com.margelo.nitro.renderer.MaterialSeed") }
  private val seedSet by lazy {
    seed?.method("set", Integer::class.java, Boolean::class.javaPrimitiveType!!)
  }

  /**
   * Hands the theme's seed to Nitro UI's navigation bars. Stock bars keep their own colours; the
   * controls Flyck draws follow the seed either way.
   */
  fun setBarSeed(seedColor: Int?, dynamic: Boolean) {
    val set = seedSet
    if (set == null) {
      warnOnce("materialLook", "a nitro-ui-navigation release with the Material look (${PR}1238)")
      return
    }
    reflect("materialLook") { set.invoke(seed!!.instance, seedColor, dynamic) }
  }

  // androidBundleProvider — lets a module pick the JavaScript bundle file each Release start runs.
  private val hostSetBundleFileProvider by lazy { host?.method("setBundleFileProvider", Function1::class.java) }
  private val hostSetBundleLoadFailed by lazy { host?.method("setBundleLoadFailed", Function2::class.java) }

  /**
   * Hands Nitro UI the bundle file to run on each Release start and reload, and a callback for when
   * that file throws while loading. Returns false, after one warning, on stock Nitro UI.
   */
  fun setBundleProvider(provider: (Context) -> String?, loadFailed: (String, Throwable) -> Unit): Boolean {
    val setProvider = hostSetBundleFileProvider
    val setFailed = hostSetBundleLoadFailed
    if (setProvider == null || setFailed == null) {
      warnOnce("androidBundleProvider", "the nitro-ui-runtime bundle provider from Flyck's patch (0.4.0 lacks it)")
      return false
    }
    if (reflect("androidBundleProvider") { setProvider.invoke(host!!.instance, provider) } == null) return false
    return reflect("androidBundleProvider") { setFailed.invoke(host!!.instance, loadFailed) } != null
  }
}

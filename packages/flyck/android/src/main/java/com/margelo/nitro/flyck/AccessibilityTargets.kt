package com.margelo.nitro.flyck

/**
 * How many views hold custom accessibility actions now. A controls package that adds them sets
 * `count`; tests read it after a collection to catch rows kept alive.
 */
object AccessibilityTargets {
  @Volatile var count: () -> Int = { 0 }
}

internal fun trackedAccessibilityTargets(): Int {
  Runtime.getRuntime().gc()
  return AccessibilityTargets.count()
}

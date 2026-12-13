package com.margelo.nitro.flyck

import android.content.pm.ApplicationInfo
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import java.lang.ref.WeakReference

class HybridNativeViewLifetime : HybridNativeViewLifetimeSpec() {
  override fun probe(view: HybridViewSpec): ViewProbe? {
    val element = (view as? NativeView)?.nativeState?.view ?: return null
    if ((element.context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) == 0) return null
    val handle = WeakReference(element)
    val alive: Callback<() -> Boolean> = Callback.native { handle.get() != null }
    return ViewProbe(alive)
  }

  companion object : HybridNativeViewLifetimeSpec.Companion {
    override fun constructor() = HybridNativeViewLifetime()
  }
}

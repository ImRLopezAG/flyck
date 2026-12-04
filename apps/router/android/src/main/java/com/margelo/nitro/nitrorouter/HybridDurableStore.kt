package com.margelo.nitro.nitrorouter

import android.content.Context
import com.margelo.nitro.renderer.AndroidHost

class HybridDurableStore : HybridDurableStoreSpec() {
  private val preferences by lazy {
    AndroidHost.context.getSharedPreferences("nitro-router.durable", Context.MODE_PRIVATE)
  }

  override fun getItem(key: String): String? = preferences.getString(key, null)

  override fun setItem(key: String, value: String) {
    // Committed before returning, so a kill right after a mutation keeps it.
    preferences.edit().putString(key, value).commit()
  }

  override fun removeItem(key: String) {
    preferences.edit().remove(key).commit()
  }

  companion object : HybridDurableStoreSpec.Companion {
    override fun constructor() = HybridDurableStore()
  }
}

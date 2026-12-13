package com.margelo.nitro.flyck

import com.margelo.nitro.core.RuntimeResources

/**
 * Removes the native listeners a JavaScript runtime registered when that runtime closes: a reload
 * in development, or a restart. Their callbacks can't be called after it closes (Nitro logs
 * "the underlying `Dispatcher` has already been destroyed" for each call), and native stores such
 * as `AppLifecycleStore` outlive the runtime. A Hybrid object that keeps a JavaScript callback in
 * such a store passes the listener's removal to [add]; Nitro UI closes the runtime's resources,
 * and with them this scope, before the next runtime starts.
 */
object RuntimeListeners {
  private class Scope : AutoCloseable {
    val removers = linkedMapOf<Int, () -> Unit>()
    var closed = false

    override fun close() {
      val current: List<() -> Unit>
      synchronized(RuntimeListeners) {
        if (closed) return
        closed = true
        current = removers.values.toList()
        removers.clear()
        if (scope === this) scope = null
      }
      for (remove in current) runCatching(remove)
    }
  }

  // Held strongly here: Nitro UI keeps the resources it closes weakly.
  private var scope: Scope? = null
  private var nextId = 0

  /**
   * Runs [remove] when the current runtime closes. Returns the removal to call sooner, such as from
   * a subscription's `remove`; it runs [remove] once and forgets it.
   */
  fun add(remove: () -> Unit): () -> Unit {
    val owner: Scope
    val id: Int
    synchronized(this) {
      owner = scope?.takeUnless { it.closed } ?: Scope().also { created ->
        scope = created
        // Outside a runtime, as in a unit test, nothing closes it; the caller still removes it.
        runCatching { RuntimeResources.register(created) }
      }
      id = nextId++
      owner.removers[id] = remove
    }
    return {
      val pending = synchronized(this) { owner.removers.remove(id) }
      pending?.invoke()
    }
  }
}

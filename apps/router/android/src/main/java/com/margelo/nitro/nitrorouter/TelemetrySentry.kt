package com.margelo.nitro.nitrorouter

import android.content.Context
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/** Reflection keeps apps without the build-time plugin free of Sentry's native SDK. */
internal object TelemetrySentry {
  private var started = false
  private var consentGranted = false
  private var allowed = AtomicBoolean(false)
  private fun preferences(context: Context) = context.getSharedPreferences("nitro-router.telemetry", Context.MODE_PRIVATE)
  private fun cacheRoot(context: Context) = File(context.cacheDir, "nitro-router-sentry")

  @Synchronized fun setConsent(context: Context, consent: Boolean) {
    val prefs = preferences(context)
    val change = prefs.edit().putBoolean("consent", consent)
    if (consent) {
      if (!prefs.contains("epoch")) change.putString("epoch", UUID.randomUUID().toString())
    } else {
      consentGranted = false
      // Each transport retains its own gate; granting again must not reopen an old SDK's queue.
      allowed.set(false)
      change.remove("epoch")
    }
    val saved = change.commit()
    if (consent) {
      check(saved) { "Unable to persist native telemetry consent." }
      start(context)
    } else {
      try {
        if (started) Class.forName("io.sentry.Sentry").getMethod("close").invoke(null)
      } finally {
        started = false
        check(!cacheRoot(context).exists() || cacheRoot(context).deleteRecursively()) { "Unable to discard native telemetry reports." }
      }
      check(saved) { "Unable to persist native telemetry consent." }
    }
  }
  @Synchronized fun start(context: Context) {
    val prefs = preferences(context)
    val epoch = prefs.getString("epoch", null)
    if (!prefs.getBoolean("consent", false) || epoch == null) {
      setConsent(context, false)
      return
    }
    consentGranted = true
    if (started) return
    val resource = context.resources.getIdentifier("nitro_router_sentry", "raw", context.packageName)
    if (resource == 0) return
    val config = context.resources.openRawResource(resource).bufferedReader().use { JSONObject(it.readText()) }
    val sdk = Class.forName("io.sentry.android.core.SentryAndroid")
    val gate = AtomicBoolean(true)
    val gateType = Class.forName("io.sentry.transport.ITransportGate")
    val transportGate = java.lang.reflect.Proxy.newProxyInstance(gateType.classLoader, arrayOf(gateType)) { _, method, _ ->
      if (method.name == "isConnected") gate.get() else null
    }
    val callback = Class.forName("io.sentry.Sentry\$OptionsConfiguration")
    val configure = java.lang.reflect.Proxy.newProxyInstance(callback.classLoader, arrayOf(callback)) { _, method, args ->
      if (method.name == "configure") {
        val options = args!![0]
        options.javaClass.getMethod("setDsn", String::class.java).invoke(options, config.getString("dsn"))
        for ((key, setter) in listOf("release" to "setRelease", "environment" to "setEnvironment")) {
          if (config.has(key) && !config.isNull(key)) options.javaClass.getMethod(setter, String::class.java).invoke(options, config.getString(key))
        }
        options.javaClass.getMethod("setCacheDirPath", String::class.java).invoke(options, File(cacheRoot(context), epoch).path)
        options.javaClass.getMethod("setTransportGate", gateType).invoke(options, transportGate)
        options.javaClass.getMethod("setFlushTimeoutMillis", Long::class.javaPrimitiveType).invoke(options, 0L)
        options.javaClass.getMethod("setShutdownTimeoutMillis", Long::class.javaPrimitiveType).invoke(options, 0L)
        options.javaClass.getMethod("setEnableAutoSessionTracking", Boolean::class.javaPrimitiveType).invoke(options, true)
      }
      null
    }
    sdk.getMethod("init", Context::class.java, callback).invoke(null, context.applicationContext, configure)
    allowed = gate
    started = true
  }
  @Synchronized fun capture(envelope: String) {
    if (!consentGranted) return
    check(started) { "Native Sentry transport unavailable; run setup." }
    val sdk = Class.forName("io.sentry.Sentry")
    val hub = sdk.getMethod("getCurrentHub").invoke(null)
    val options = Class.forName("io.sentry.IHub").getMethod("getOptions").invoke(hub)
    val serializer = options.javaClass.getMethod("getSerializer").invoke(options)
    val parsed = Class.forName("io.sentry.ISerializer").getMethod("deserializeEnvelope", java.io.InputStream::class.java)
      .invoke(serializer, ByteArrayInputStream(envelope.toByteArray(Charsets.UTF_8)))
    check(parsed != null) { "Invalid Sentry envelope" }
    // The hub captures envelopes; the static Sentry API has no such method.
    Class.forName("io.sentry.IHub").getMethod("captureEnvelope", Class.forName("io.sentry.SentryEnvelope")).invoke(hub, parsed)
  }
  @Synchronized fun breadcrumb(json: String) {
    if (!consentGranted) return
    check(started) { "Native Sentry transport unavailable; run setup." }
    val value = JSONObject(json)
    val type = Class.forName("io.sentry.Breadcrumb")
    val timestamp = if (value.has("timestamp")) (value.getDouble("timestamp") * 1000).toLong() else System.currentTimeMillis()
    val crumb = type.getConstructor(java.util.Date::class.java).newInstance(java.util.Date(timestamp))
    for (key in listOf("category", "message")) if (value.has(key)) {
      type.getMethod("set" + key.replaceFirstChar { it.uppercaseChar() }, String::class.java).invoke(crumb, value.getString(key))
    }
    val data = value.optJSONObject("data")
    if (data != null) for (key in data.keys()) {
      val item = data.get(key)
      if (item != JSONObject.NULL) type.getMethod("setData", String::class.java, Any::class.java).invoke(crumb, key, item)
    }
    Class.forName("io.sentry.Sentry").getMethod("addBreadcrumb", type).invoke(null, crumb)
  }
}

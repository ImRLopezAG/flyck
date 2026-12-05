package com.margelo.nitro.nitrorouter

import android.content.Context
import org.json.JSONObject
import java.io.ByteArrayInputStream

/** Reflection keeps apps without the build-time plugin free of Sentry's native SDK. */
internal object TelemetrySentry {
  private var started = false
  @Synchronized fun start(context: Context) {
    if (started) return
    val resource = context.resources.getIdentifier("nitro_router_sentry", "raw", context.packageName)
    if (resource == 0) return
    val config = context.resources.openRawResource(resource).bufferedReader().use { JSONObject(it.readText()) }
    val sdk = Class.forName("io.sentry.android.core.SentryAndroid")
    val callback = Class.forName("io.sentry.Sentry\$OptionsConfiguration")
    val configure = java.lang.reflect.Proxy.newProxyInstance(callback.classLoader, arrayOf(callback)) { _, method, args ->
      if (method.name == "configure") {
        val options = args!![0]
        options.javaClass.getMethod("setDsn", String::class.java).invoke(options, config.getString("dsn"))
        for ((key, setter) in listOf("release" to "setRelease", "environment" to "setEnvironment")) {
          if (config.has(key) && !config.isNull(key)) options.javaClass.getMethod(setter, String::class.java).invoke(options, config.getString(key))
        }
        options.javaClass.getMethod("setEnableAutoSessionTracking", Boolean::class.javaPrimitiveType).invoke(options, true)
      }
      null
    }
    sdk.getMethod("init", Context::class.java, callback).invoke(null, context.applicationContext, configure)
    started = true
  }
  fun capture(envelope: String) {
    check(started) { "Native Sentry transport unavailable; run setup." }
    val sdk = Class.forName("io.sentry.Sentry")
    val hub = sdk.getMethod("getCurrentHub").invoke(null)
    val options = Class.forName("io.sentry.IHub").getMethod("getOptions").invoke(hub)
    val serializer = options.javaClass.getMethod("getSerializer").invoke(options)
    val parsed = Class.forName("io.sentry.ISerializer").getMethod("deserializeEnvelope", java.io.InputStream::class.java)
      .invoke(serializer, ByteArrayInputStream(envelope.toByteArray(Charsets.UTF_8)))
    check(parsed != null) { "Invalid Sentry envelope" }
    sdk.getMethod("captureEnvelope", Class.forName("io.sentry.SentryEnvelope")).invoke(null, parsed)
  }
  fun breadcrumb(json: String) {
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

package io.sentry
import io.sentry.transport.ITransportGate

class Options {
  var dsn = ""
  var release = ""
  var environment = ""
  var cacheDirPath = ""
  var transportGate: ITransportGate? = null
  var flushTimeoutMillis = 2000L
  var shutdownTimeoutMillis = 2000L
  var enableAutoSessionTracking = false
}
class Sentry {
  fun interface OptionsConfiguration { fun configure(options: Options) }
  companion object {
    var starts = 0
    var closes = 0
    lateinit var options: Options
    @JvmStatic fun close() {
      check(!options.transportGate!!.isConnected())
      check(options.flushTimeoutMillis == 0L && options.shutdownTimeoutMillis == 0L)
      closes++
    }
  }
}

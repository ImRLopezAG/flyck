package com.margelo.nitro.flyck_telemetry
import android.content.Context
import io.sentry.Sentry
import java.io.File

fun main(args: Array<String>) {
  val context = Context(File(args[0]))
  TelemetrySentry.start(context)
  check(Sentry.starts == 0) { "Fresh install must not initialize the SDK" }
  TelemetrySentry.capture("ignored without consent")
  TelemetrySentry.breadcrumb("ignored without consent")
  TelemetrySentry.setConsent(context, true)
  check(context.prefs.getBoolean("consent", false))
  check(Sentry.starts == 1)
  val first = Sentry.options
  val cache = File(first.cacheDirPath)
  cache.mkdirs()
  File(cache, "report").writeText("queued crash")
  TelemetrySentry.start(context)
  check(Sentry.starts == 1)
  TelemetrySentry.setConsent(context, false)
  check(Sentry.closes == 1 && !cache.exists())
  check(!context.prefs.getBoolean("consent", true))
  TelemetrySentry.start(context)
  check(Sentry.starts == 1)
  TelemetrySentry.setConsent(context, true)
  check(Sentry.starts == 2)
  check(first.cacheDirPath != Sentry.options.cacheDirPath)
  check(!first.transportGate!!.isConnected()) { "Regrant must not reopen the old transport" }
  check(Sentry.options.transportGate!!.isConnected())
  context.prefs.canCommit = false
  check(runCatching { TelemetrySentry.setConsent(context, false) }.isFailure)
  check(Sentry.closes == 2 && !Sentry.options.transportGate!!.isConnected())
  println("PASS: Android native consent defaults, persistence, revoke, purge, regrant isolation and failed persistence")
}

package io.sentry.android.core
import android.content.Context
import io.sentry.Options
import io.sentry.Sentry
class SentryAndroid {
  companion object {
    @JvmStatic fun init(context: Context, callback: Sentry.OptionsConfiguration) {
      Sentry.options = Options().also { callback.configure(it) }
      check(Sentry.options.enableAutoSessionTracking)
      Sentry.starts++
    }
  }
}

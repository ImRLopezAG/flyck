package android.content

import java.io.File
import java.io.ByteArrayInputStream

class Context(val cacheDir: File) {
  val applicationContext get() = this
  val packageName = "test.telemetry"
  val resources = Resources()
  val prefs = Preferences()
  fun getSharedPreferences(name: String, mode: Int) = prefs
  companion object { const val MODE_PRIVATE = 0 }
}
class Resources {
  fun getIdentifier(name: String, kind: String, packageName: String) = 1
  fun openRawResource(id: Int) = ByteArrayInputStream("{}".toByteArray())
}
class Preferences {
  private val values = mutableMapOf<String, Any>()
  var canCommit = true
  fun contains(key: String) = values.containsKey(key)
  fun getString(key: String, fallback: String?) = values[key] as? String ?: fallback
  fun getBoolean(key: String, fallback: Boolean) = values[key] as? Boolean ?: fallback
  fun edit() = Editor()
  inner class Editor {
    fun putBoolean(key: String, value: Boolean) = apply { values[key] = value }
    fun putString(key: String, value: String) = apply { values[key] = value }
    fun remove(key: String) = apply { values.remove(key) }
    fun commit() = canCommit
  }
}

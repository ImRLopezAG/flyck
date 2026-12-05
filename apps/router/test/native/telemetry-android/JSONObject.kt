package org.json
class JSONObject(source: String) {
  fun getString(key: String) = "https://test@example.com/1"
  fun has(key: String) = key == "dsn"
  fun isNull(key: String) = false
  fun optJSONObject(key: String): JSONObject? = null
  fun getDouble(key: String) = 0.0
  fun keys() = emptyList<String>().iterator()
  fun get(key: String): Any = NULL
  companion object { val NULL = Any() }
}

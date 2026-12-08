package com.margelo.nitro.flyck_auth

import com.margelo.nitro.flyck.PrivacyShield
import com.margelo.nitro.flyck.LockCover

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.RequestBody.Companion.toRequestBody
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.browser.customtabs.CustomTabsIntent
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Values encrypted with an AES-GCM key that never leaves the Android Keystore, stored as
 * base64 `iv + ciphertext` in the app's private preferences.
 */
internal object SecureItems {
  private const val KEYSTORE = "AndroidKeyStore"
  private const val ALIAS = "flyck.secure"
  private const val PREFERENCES = "flyck.secure"
  private const val IV_BYTES = 12

  private val preferences by lazy { AndroidHost.context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE) }

  @Synchronized
  private fun key(): SecretKey {
    val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return generator.generateKey()
  }

  fun get(name: String): String? {
    val stored = preferences.getString(name, null) ?: return null
    return try {
      val bytes = Base64.decode(stored, Base64.NO_WRAP)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, IV_BYTES))
      String(cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES), Charsets.UTF_8)
    } catch (error: Exception) {
      // The key is gone (app data restored to another device, or the Keystore was reset):
      // the value can never be read again.
      preferences.edit().remove(name).commit()
      null
    }
  }

  fun set(name: String, value: String) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    val encrypted = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
    preferences.edit().putString(name, Base64.encodeToString(encrypted, Base64.NO_WRAP)).commit()
  }

  fun delete(name: String) {
    preferences.edit().remove(name).commit()
  }
}

/**
 * The sign-in running in a Custom Tab. The redirect to its callback URL reaches
 * `FlyckActivity` as an intent, which hands it here before routing sees it.
 */
internal object AuthSessions {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var pending: Pending? = null

  private class Pending(val callbackUrl: String, val promise: Promise<String?>, val stop: () -> Unit)

  fun matches(url: String, callbackUrl: String): Boolean {
    if (!url.regionMatches(0, callbackUrl, 0, callbackUrl.length, ignoreCase = true)) return false
    return url.length == callbackUrl.length || url[callbackUrl.length] in "?#/"
  }

  /** Completes the pending sign-in with `url` when it is its callback; true when it was consumed. */
  @Synchronized
  fun complete(url: String): Boolean {
    val current = pending ?: return false
    if (!matches(url, current.callbackUrl)) return false
    finish(current, url)
    return true
  }

  @Synchronized
  private fun finish(current: Pending, url: String?) {
    if (pending !== current) return
    pending = null
    current.stop()
    current.promise.resolve(url)
  }

  fun start(url: String, callbackUrl: String): Promise<String?> {
    val promise = Promise<String?>()
    mainHandler.post {
      val activity =
        try {
          AndroidHost.activity
        } catch (error: Exception) {
          promise.reject(error)
          return@post
        }
      // The user closing the tab brings the activity back without a callback intent, which
      // would have arrived first through `onNewIntent`.
      var left = false
      lateinit var session: Pending
      val observer = LifecycleEventObserver { _, event ->
        when (event) {
          Lifecycle.Event.ON_PAUSE -> left = true
          Lifecycle.Event.ON_RESUME -> if (left) mainHandler.postDelayed({ finish(session, null) }, CANCEL_GRACE_MS)
          else -> Unit
        }
      }
      session = Pending(callbackUrl, promise) { mainHandler.post { activity.lifecycle.removeObserver(observer) } }
      synchronized(this) {
        pending?.let { finish(it, null) }
        pending = session
      }
      activity.lifecycle.addObserver(observer)
      try {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(activity, Uri.parse(url))
      } catch (error: Exception) {
        synchronized(this) { if (pending === session) pending = null }
        session.stop()
        promise.reject(error)
      }
    }
    return promise
  }

  /** How long after the activity resumes a callback intent may still arrive. */
  private const val CANCEL_GRACE_MS = 500L
}

class HybridAuthNative : HybridAuthNativeSpec() {
  private val authHttp = okhttp3.OkHttpClient.Builder()
    .cookieJar(okhttp3.CookieJar.NO_COOKIES)
    .cache(null)
    .followRedirects(false)
    .followSslRedirects(false)
    .callTimeout(30, java.util.concurrent.TimeUnit.SECONDS)
    .build()

  override fun request(url: String, method: String, headers: String, body: String?): Promise<String> = Promise.async {
    try {
      val fields = org.json.JSONObject(headers)
      val builder = okhttp3.Request.Builder().url(url)
      fields.keys().forEach { name -> builder.header(name, fields.getString(name)) }
      val contentType = fields.optString("content-type", "application/json").toMediaTypeOrNull()
      // OkHttp refuses a body on GET and HEAD. The JS side rejects a non-empty one, so only an
      // empty body is dropped here; anything else still reaches OkHttp and fails loudly.
      val bodyless = method.uppercase() == "GET" || method.uppercase() == "HEAD"
      val payload = if (bodyless && body.isNullOrEmpty()) null else body?.toRequestBody(contentType)
      builder.method(method, payload)
      authHttp.newCall(builder.build()).execute().use { response ->
        if (response.code in 300..399) throw Exception("Auth request failed.")
        val responseHeaders = org.json.JSONObject()
        response.headers.names().forEach { name -> responseHeaders.put(name.lowercase(), response.headers.values(name).joinToString(", ")) }
        org.json.JSONObject().put("status", response.code).put("headers", responseHeaders).put("body", response.body?.string() ?: "").toString()
      }
    } catch (_: Exception) { throw Exception("Auth request failed.") }
  }

  override fun secureGet(key: String): Promise<String?> = Promise.parallel { SecureItems.get(key) }

  override fun secureSet(key: String, value: String): Promise<Unit> = Promise.parallel { SecureItems.set(key, value) }

  override fun secureDelete(key: String): Promise<Unit> =
    Promise.parallel {
      SecureItems.delete(key)
      // biometric — begin
      ProtectedItems.delete(key)
      // biometric — end
    }

  override fun secureDeleteCopy(key: String, protectedCopy: Boolean): Promise<Unit> =
    Promise.parallel {
      if (!protectedCopy) {
        SecureItems.delete(key)
        return@parallel
      }
      // biometric — begin
      ProtectedItems.delete(key)
      // biometric — end
    }

  override fun openAuthSession(url: String, callbackUrl: String, ephemeral: Boolean): Promise<String?> =
    AuthSessions.start(url, callbackUrl)

  // biometric — begin
  override fun biometricStatus(): BiometricStatusInfo = Biometrics.status()

  override fun authenticate(prompt: String, allowDeviceCredential: Boolean): Promise<BiometricOutcome> =
    Biometrics.authenticate(prompt, allowDeviceCredential)

  override fun secureSetProtected(key: String, value: String, allowDeviceCredential: Boolean): Promise<Unit> =
    Promise.parallel { ProtectedItems.set(key, value, allowDeviceCredential) }

  override fun secureGetProtected(key: String, prompt: String): Promise<ProtectedRead> = ProtectedItems.get(key, prompt)

  override fun setPrivacyShield(enabled: Boolean) = PrivacyShield.setEnabled(enabled)

  // Android marks the window secure instead of covering it; there is nothing to remove.
  override fun releasePrivacyShield() = Unit

  override fun showLockCover(title: String, action: String, dark: Boolean, onUnlock: Callback<() -> Unit>) =
    LockCover.show(title, action, dark) { onUnlock.callAndForget() }

  override fun hideLockCover() = LockCover.hide()
  // biometric — end

  companion object : HybridAuthNativeSpec.Companion {
    override fun constructor() = HybridAuthNative()
  }
}

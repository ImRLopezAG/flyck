package com.margelo.nitro.nitrorouter

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.MGF1ParameterSpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
import javax.crypto.spec.SecretKeySpec

/** BiometricPrompt on the app's activity, which Nitro UI's runtime makes an AppCompat one. */
internal object Biometrics {
  private val mainHandler = Handler(Looper.getMainLooper())

  fun authenticators(allowDeviceCredential: Boolean): Int =
    // Device credential with a strong biometric needs Android 11; before it, biometrics alone.
    if (allowDeviceCredential && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
    else BIOMETRIC_STRONG

  fun status(): BiometricStatusInfo {
    val context = AndroidHost.context
    val result = BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG)
    val enrolled = result == BiometricManager.BIOMETRIC_SUCCESS
    val available = enrolled || result == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
    return BiometricStatusInfo(available, enrolled, if (available) kind(context) else BiometricKind.NONE)
  }

  private fun kind(context: Context): BiometricKind {
    val packages = context.packageManager
    return when {
      packages.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT) -> BiometricKind.FINGERPRINT
      packages.hasSystemFeature(PackageManager.FEATURE_FACE) -> BiometricKind.FACE
      packages.hasSystemFeature(PackageManager.FEATURE_IRIS) -> BiometricKind.IRIS
      else -> BiometricKind.NONE
    }
  }

  fun outcome(errorCode: Int): BiometricOutcome =
    when (errorCode) {
      BiometricPrompt.ERROR_LOCKOUT, BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> BiometricOutcome.LOCKOUT
      BiometricPrompt.ERROR_HW_UNAVAILABLE,
      BiometricPrompt.ERROR_HW_NOT_PRESENT,
      BiometricPrompt.ERROR_NO_BIOMETRICS,
      BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL,
      BiometricPrompt.ERROR_SECURITY_UPDATE_REQUIRED -> BiometricOutcome.UNAVAILABLE
      else -> BiometricOutcome.CANCEL
    }

  /**
   * Shows the prompt and calls `done` once with how it ended and, on success, the unlocked
   * crypto object. `cancelLabel` is the negative button, which BiometricPrompt needs without a
   * device credential.
   */
  fun prompt(
    title: String,
    allowDeviceCredential: Boolean,
    crypto: BiometricPrompt.CryptoObject?,
    done: (BiometricOutcome, BiometricPrompt.CryptoObject?) -> Unit,
  ) {
    mainHandler.post {
      val activity =
        try {
          AndroidHost.activity as? FragmentActivity
        } catch (error: Exception) {
          null
        }
      if (activity == null || activity.isFinishing) return@post done(BiometricOutcome.UNAVAILABLE, null)
      val allowed = authenticators(allowDeviceCredential)
      val info =
        BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(allowed).apply {
          if (allowed and DEVICE_CREDENTIAL == 0) setNegativeButtonText(activity.getString(android.R.string.cancel))
        }.build()
      var finished = false
      val callback =
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            if (finished) return
            finished = true
            done(BiometricOutcome.SUCCESS, result.cryptoObject)
          }

          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            if (finished) return
            finished = true
            done(outcome(errorCode), null)
          }
          // A finger that does not match keeps the prompt open for another try.
        }
      val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
      try {
        if (crypto != null) prompt.authenticate(info, crypto) else prompt.authenticate(info)
      } catch (error: Exception) {
        if (!finished) {
          finished = true
          done(BiometricOutcome.UNAVAILABLE, null)
        }
      }
    }
  }

  fun authenticate(title: String, allowDeviceCredential: Boolean): Promise<BiometricOutcome> {
    val promise = Promise<BiometricOutcome>()
    prompt(title, allowDeviceCredential, null) { outcome, _ -> promise.resolve(outcome) }
    return promise
  }
}

/**
 * Values behind biometrics. Each item has its own Keystore RSA key pair whose private key needs
 * the user's authentication for every use and, unless the device credential is allowed, is
 * invalidated by a new enrollment. Writing needs no prompt: the value is encrypted with a fresh
 * AES key, and that key is wrapped with the public key. Reading unwraps it through
 * BiometricPrompt's `CryptoObject`.
 */
internal object ProtectedItems {
  private const val KEYSTORE = "AndroidKeyStore"
  private const val PREFERENCES = "nitro-router.secure.protected"
  private const val IV_BYTES = 12
  private val oaep = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)

  private val preferences by lazy { AndroidHost.context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE) }

  private fun alias(name: String) = "nitro-router.protected.$name"

  private fun keyStore() = KeyStore.getInstance(KEYSTORE).apply { load(null) }

  @Synchronized
  fun set(name: String, value: String, allowDeviceCredential: Boolean) {
    val alias = alias(name)
    val store = keyStore()
    if (store.containsAlias(alias)) store.deleteEntry(alias)
    val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, KEYSTORE)
    val spec =
      KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setKeySize(2048)
        .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
        .setUserAuthenticationRequired(true)
        .setInvalidatedByBiometricEnrollment(!allowDeviceCredential)
        .apply {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            setUserAuthenticationParameters(0, Biometrics.authenticators(allowDeviceCredential))
          }
        }
    generator.initialize(spec.build())
    val pair = generator.generateKeyPair()
    // The Keystore's public key cannot run OAEP with these parameters itself; a copy can.
    val publicKey =
      KeyFactory.getInstance(pair.public.algorithm).generatePublic(X509EncodedKeySpec(pair.public.encoded))
    val dataKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES).apply { init(256) }.generateKey()
    val wrap = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding").apply {
      init(Cipher.ENCRYPT_MODE, publicKey, oaep)
    }
    val wrapped = wrap.doFinal(dataKey.encoded)
    val aes = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, dataKey) }
    val body = aes.iv + aes.doFinal(value.toByteArray(Charsets.UTF_8))
    val stored = ByteBuffer.allocate(4 + wrapped.size + body.size).putInt(wrapped.size).put(wrapped).put(body).array()
    preferences.edit().putString(name, Base64.encodeToString(stored, Base64.NO_WRAP)).commit()
  }

  fun get(name: String, prompt: String): Promise<ProtectedRead> {
    val promise = Promise<ProtectedRead>()
    val stored = preferences.getString(name, null)
    if (stored == null) {
      promise.resolve(ProtectedRead(BiometricOutcome.MISSING, null))
      return promise
    }
    val cipher =
      try {
        val key = keyStore().getKey(alias(name), null) as? PrivateKey ?: throw KeyPermanentlyInvalidatedException()
        Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding").apply { init(Cipher.DECRYPT_MODE, key, oaep) }
      } catch (error: KeyPermanentlyInvalidatedException) {
        // A new enrollment invalidated the key: the value can never be read again.
        delete(name)
        promise.resolve(ProtectedRead(BiometricOutcome.INVALIDATED, null))
        return promise
      } catch (error: Exception) {
        promise.resolve(ProtectedRead(BiometricOutcome.UNAVAILABLE, null))
        return promise
      }
    // Whether the device credential was allowed is fixed in the key; offer it when the key accepts it.
    Biometrics.prompt(prompt, allowsDeviceCredential(name), BiometricPrompt.CryptoObject(cipher)) { outcome, crypto ->
      if (outcome != BiometricOutcome.SUCCESS) return@prompt promise.resolve(ProtectedRead(outcome, null))
      try {
        val bytes = ByteBuffer.wrap(Base64.decode(stored, Base64.NO_WRAP))
        val wrapped = ByteArray(bytes.int).also { bytes.get(it) }
        val body = ByteArray(bytes.remaining()).also { bytes.get(it) }
        val dataKey = SecretKeySpec(crypto!!.cipher!!.doFinal(wrapped), KeyProperties.KEY_ALGORITHM_AES)
        val aes = Cipher.getInstance("AES/GCM/NoPadding").apply {
          init(Cipher.DECRYPT_MODE, dataKey, GCMParameterSpec(128, body, 0, IV_BYTES))
        }
        val value = String(aes.doFinal(body, IV_BYTES, body.size - IV_BYTES), Charsets.UTF_8)
        promise.resolve(ProtectedRead(BiometricOutcome.SUCCESS, value))
      } catch (error: Exception) {
        delete(name)
        promise.resolve(ProtectedRead(BiometricOutcome.INVALIDATED, null))
      }
    }
    return promise
  }

  private fun allowsDeviceCredential(name: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
    return try {
      val key = keyStore().getKey(alias(name), null) as? PrivateKey ?: return false
      val factory = KeyFactory.getInstance(key.algorithm, KEYSTORE)
      val info = factory.getKeySpec(key, android.security.keystore.KeyInfo::class.java)
      info.userAuthenticationType and KeyProperties.AUTH_DEVICE_CREDENTIAL != 0
    } catch (error: Exception) {
      false
    }
  }

  @Synchronized
  fun delete(name: String) {
    preferences.edit().remove(name).commit()
    try {
      keyStore().deleteEntry(alias(name))
    } catch (error: Exception) {
      // Nothing stored under it.
    }
  }
}

/**
 * While on, the activity's window is marked secure: the app switcher shows it blank and
 * screenshots are blocked. `NitroRouterActivity` applies it again to a recreated activity.
 */
internal object PrivacyShield {
  @Volatile var enabled = false
    private set

  private val mainHandler = Handler(Looper.getMainLooper())

  fun setEnabled(on: Boolean) {
    enabled = on
    mainHandler.post {
      val activity =
        try {
          AndroidHost.activity
        } catch (error: Exception) {
          return@post
        }
      apply(activity.window)
    }
  }

  fun apply(window: android.view.Window) {
    if (enabled) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }
}

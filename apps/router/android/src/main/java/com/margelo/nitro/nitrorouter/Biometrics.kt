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
import android.app.Activity
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.google.android.material.button.MaterialButton
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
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
 * While on, the activity's window and its dialogs' windows (which is how sheets show) are marked
 * secure: the app switcher shows them blank and screenshots are blocked. A dialog has a window of
 * its own that does not take the activity's flag, so each one is marked as it starts.
 * `NitroRouterActivity` applies it again to a recreated activity.
 */
internal object PrivacyShield {
  /** Whether the biometric lock asks for the shield. */
  @Volatile private var lockEnabled = false

  /** Whether the visible screen blocks screenshots (a route's `secure` option). */
  @Volatile private var screenBlocksCapture = false

  /** Whether the visible screen asks to be hidden in the app switcher only. */
  @Volatile private var screenHidesSwitcher = false

  /** Whether windows are marked secure now, for either reason. */
  val enabled: Boolean
    get() = wanted

  private val wanted: Boolean
    // Below Android 13 only the secure flag blanks the app switcher.
    get() =
      lockEnabled ||
        screenBlocksCapture ||
        (screenHidesSwitcher && android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU)

  /** Whether this shield turned the app switcher snapshot off, so it turns it back on. */
  private var recentsHidden = false

  private val mainHandler = Handler(Looper.getMainLooper())

  private val dialogWatcher =
    object : androidx.fragment.app.FragmentManager.FragmentLifecycleCallbacks() {
      override fun onFragmentStarted(manager: androidx.fragment.app.FragmentManager, fragment: androidx.fragment.app.Fragment) {
        if (fragment is androidx.fragment.app.DialogFragment) {
          fragment.dialog?.window?.let(::apply)
          // A sheet that opens while the app is not in front goes under the switcher cover.
          mainHandler.post { raiseSwitcherCover() }
        }
      }
    }

  /** The biometric lock's reason. */
  fun setEnabled(on: Boolean) {
    lockEnabled = on
    refresh()
  }

  /** The visible screen's reason; it never changes what the lock asked for. */
  fun setScreen(blockCapture: Boolean, hideSwitcher: Boolean) {
    screenBlocksCapture = blockCapture
    screenHidesSwitcher = hideSwitcher
    refresh()
  }

  private fun refresh() {
    mainHandler.post {
      val activity =
        try {
          AndroidHost.activity
        } catch (error: Exception) {
          return@post
        }
      apply(activity)
    }
  }

  /** Marks the activity's window and every dialog it shows now or later. */
  fun apply(activity: Activity) {
    applyRecents(activity)
    apply(activity.window)
    val manager = (activity as? androidx.fragment.app.FragmentActivity)?.supportFragmentManager ?: return
    manager.unregisterFragmentLifecycleCallbacks(dialogWatcher)
    manager.registerFragmentLifecycleCallbacks(dialogWatcher, true)
    applyToDialogs(manager)
  }

  private fun applyToDialogs(manager: androidx.fragment.app.FragmentManager) {
    for (fragment in manager.fragments) {
      if (fragment is androidx.fragment.app.DialogFragment) fragment.dialog?.window?.let(::apply)
      if (fragment.isAdded) applyToDialogs(fragment.childFragmentManager)
    }
  }

  /**
   * The windows this shield marked secure. A window the app or a library marked secure itself is
   * never cleared here. Weak, so a closed dialog's window is not kept.
   */
  private val owned = java.util.Collections.newSetFromMap(java.util.WeakHashMap<android.view.Window, Boolean>())

  /**
   * Android 13 and later can blank the app switcher snapshot without blocking screenshots. The
   * lock and a screen that blocks capture use the secure flag, which blanks it already.
   */
  private fun applyRecents(activity: Activity) {
    if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU) return
    val hide = screenHidesSwitcher && !screenBlocksCapture && !lockEnabled
    if (hide) {
      activity.setRecentsScreenshotEnabled(false)
      recentsHidden = true
    } else if (recentsHidden) {
      // Only what this shield turned off: a recreated activity starts enabled again.
      activity.setRecentsScreenshotEnabled(true)
      recentsHidden = false
    }
  }

  /**
   * The opaque window this shield lays over a screen that hides itself in the app switcher only,
   * while its activity is not in front. Recents opened from the app shows the live task surface
   * instead of the snapshot `setRecentsScreenshotEnabled` controls, so the screen is covered as
   * soon as the activity pauses and uncovered when it resumes. It is a window of its own, added
   * after the activity's dialogs (which is how sheets show), because a view inside the activity
   * cannot draw over another window; a dialog that starts while the activity is not in front
   * raises it again. No secure flag: screenshots of the screen keep working.
   */
  private var switcherCover: View? = null
  private var switcherCoverHost: Activity? = null

  /** Whether the activity is out of front with the cover wanted. */
  private var coveredActivity: Activity? = null

  /** Whether the visible screen wants the cover while it is not in front. */
  private val coversSwitcher: Boolean
    get() = screenHidesSwitcher && !screenBlocksCapture && !lockEnabled

  /** The activity left the front (paused, or lost top-resumed in multi-window). Call on the main thread. */
  fun onBackground(activity: Activity) {
    if (!coversSwitcher || activity.isFinishing) return
    coveredActivity = activity
    if (switcherCover?.isAttachedToWindow == true && switcherCoverHost === activity) return
    addSwitcherCover(activity)
  }

  /** The activity is in front again. Call on the main thread. */
  fun onForeground() {
    coveredActivity = null
    removeSwitcherCover()
  }

  /** The activity is going away: its cover window goes with it, and a recreated one covers itself. */
  fun onDestroyed(activity: Activity) {
    if (coveredActivity === activity) coveredActivity = null
    if (switcherCoverHost === activity) removeSwitcherCover()
  }

  /** Puts the switcher cover back on top after a window was added above it. Call on the main thread. */
  fun raiseSwitcherCover() {
    val activity = coveredActivity ?: return
    if (!coversSwitcher || activity.isFinishing) return
    addSwitcherCover(activity)
  }

  private fun addSwitcherCover(activity: Activity) {
    removeSwitcherCover()
    val token = activity.window.attributes.token ?: return
    val night =
      (activity.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
        android.content.res.Configuration.UI_MODE_NIGHT_YES
    val cover =
      View(activity).apply {
        setBackgroundColor(if (night) Color.BLACK else Color.WHITE)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      }
    val params =
      WindowManager.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.TYPE_APPLICATION,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
          WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
          WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
          WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.OPAQUE,
      ).apply {
        this.token = token
        title = "nitro-router switcher cover"
        // An edge-to-edge screen draws under the system bars and the cutout, so the cover does too.
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) fitInsetsTypes = 0
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
          layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
      }
    try {
      activity.windowManager.addView(cover, params)
    } catch (error: Exception) {
      // The activity's window is already gone.
      return
    }
    switcherCover = cover
    switcherCoverHost = activity
  }

  private fun removeSwitcherCover() {
    val cover = switcherCover ?: return
    try {
      if (cover.isAttachedToWindow) switcherCoverHost?.windowManager?.removeViewImmediate(cover)
    } catch (error: Exception) {
      // The activity's window is already gone.
    }
    switcherCover = null
    switcherCoverHost = null
  }

  fun apply(window: android.view.Window) {
    if (wanted) {
      if ((window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) == 0) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        owned.add(window)
      }
    } else {
      if (owned.remove(window)) window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }
}

/**
 * While the app is locked, an opaque application window above the activity, its dialogs (which
 * is how sheets show) and the toast windows. Windows of one type stack in the order they were
 * added, so the cover is added last and raised again when a toast window is added after it. It
 * is secure, takes focus and the keyboard from any field under it, and comes back on a
 * recreated activity.
 */
internal object LockCover {
  private class Request(val title: String, val action: String, val dark: Boolean, val onUnlock: () -> Unit)

  private val main = Handler(Looper.getMainLooper())
  private var request: Request? = null
  private var view: View? = null
  private var host: Activity? = null
  /** The app's windows under the cover, with their accessibility setting before it showed. */
  private val hiddenFromAccessibility = mutableListOf<Pair<View, Int>>()

  val showing: Boolean
    get() = request != null

  fun show(title: String, action: String, dark: Boolean, onUnlock: () -> Unit) {
    main.post {
      request = Request(title, action, dark, onUnlock)
      attach()
    }
  }

  fun hide() {
    main.post {
      request = null
      detach()
    }
  }

  /** Puts the cover back on top after another window was added above it. Call on the main thread. */
  fun raise() {
    if (request != null) attach()
  }

  /** Shows the cover on a recreated activity once its window can take one. */
  fun reattach(activity: Activity) {
    if (request == null) return
    activity.window.decorView.post { attach() }
  }

  private fun detach() {
    val current = view ?: return
    try {
      if (current.isAttachedToWindow) host?.windowManager?.removeViewImmediate(current)
    } catch (error: Exception) {
      // The activity's window is already gone.
    }
    view = null
    host = null
    revealToAccessibility()
  }

  /** TalkBack reaches windows under an opaque one, so the app beneath is hidden from it. */
  private fun hideFromAccessibility(activity: Activity) {
    val roots = mutableListOf(activity.window.decorView)
    (activity as? androidx.fragment.app.FragmentActivity)?.supportFragmentManager?.let { collectDialogs(it, roots) }
    for (root in roots) {
      hiddenFromAccessibility.add(root to root.importantForAccessibility)
      root.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
  }

  private fun collectDialogs(manager: androidx.fragment.app.FragmentManager, into: MutableList<View>) {
    for (fragment in manager.fragments) {
      if (fragment is androidx.fragment.app.DialogFragment) fragment.dialog?.window?.decorView?.let(into::add)
      if (fragment.isAdded) collectDialogs(fragment.childFragmentManager, into)
    }
  }

  private fun revealToAccessibility() {
    for ((root, previous) in hiddenFromAccessibility) root.importantForAccessibility = previous
    hiddenFromAccessibility.clear()
  }

  private fun attach() {
    val request = request ?: return
    val activity =
      try {
        AndroidHost.activity
      } catch (error: Exception) {
        return
      }
    if (activity.isFinishing) return
    val token = activity.window.attributes.token
    if (token == null) {
      activity.window.decorView.post { attach() }
      return
    }
    detach()
    activity.currentFocus?.let { focused ->
      (activity.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
        .hideSoftInputFromWindow(focused.windowToken, 0)
    }
    val next = build(activity, request)
    val params =
      WindowManager.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.TYPE_APPLICATION,
        WindowManager.LayoutParams.FLAG_SECURE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.OPAQUE,
      ).apply {
        this.token = token
        title = "nitro-router lock"
      }
    hideFromAccessibility(activity)
    activity.windowManager.addView(next, params)
    view = next
    host = activity
  }

  private fun build(activity: Activity, request: Request): View {
    val density = activity.resources.displayMetrics.density
    val foreground = if (request.dark) Color.WHITE else Color.BLACK
    val label =
      TextView(activity).apply {
        text = request.title
        setTextColor(foreground)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
        setTypeface(typeface, Typeface.BOLD)
        gravity = Gravity.CENTER
        isFocusable = true
      }
    ViewCompat.setAccessibilityHeading(label, true)
    val button =
      MaterialButton(activity).apply {
        text = request.action
        setOnClickListener { request.onUnlock() }
      }
    val column =
      LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        addView(label)
        addView(
          button,
          LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = (24 * density).toInt()
          },
        )
      }
    return FrameLayout(activity).apply {
      setBackgroundColor(if (request.dark) Color.BLACK else Color.WHITE)
      isClickable = true
      isFocusable = true
      isFocusableInTouchMode = true
      // The back gesture must not reach the screens under the lock.
      setOnKeyListener { _, keyCode, _ -> keyCode == android.view.KeyEvent.KEYCODE_BACK }
      addView(
        column,
        FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
          .apply { setMargins((24 * density).toInt(), 0, (24 * density).toInt(), 0) },
      )
      post { requestFocus() }
    }
  }
}

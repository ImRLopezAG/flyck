package com.margelo.nitro.flyck_purchases

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.android.billingclient.api.*
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Direct Play Billing. Acknowledge/consume only after receipt verification. */
class HybridPurchases : HybridPurchasesSpec(), AutoCloseable {
  private var catalog = mapOf<String, String>()
  private var externalVerification = false
  private val connectLock = Mutex()
  private val listeners = linkedMapOf<Int, Callback<() -> Unit>>()
  private val handler = Handler(Looper.getMainLooper())
  // Play has no running-app refund/revocation callback. Requery ownership while observed.
  private val ownershipTick = object : Runnable {
    override fun run() {
      val receivers = synchronized(listeners) { listeners.values.toList() }
      if (receivers.isEmpty()) return
      receivers.forEach { it.callAndForget() }
      scheduleTick(30_000)
    }
  }
  // The tick only runs while an Activity is started: a backgrounded app must not keep
  // requerying Play every 30 s. Returning to the foreground refreshes once, then resumes.
  private var startedActivities = 0
  private var lifecycleRegistered = false
  private val lifecycle = object : Application.ActivityLifecycleCallbacks {
    override fun onActivityStarted(activity: Activity) {
      if (startedActivities++ == 0) scheduleTick(0)
    }
    override fun onActivityStopped(activity: Activity) {
      startedActivities = maxOf(0, startedActivities - 1)
      if (startedActivities == 0) handler.removeCallbacks(ownershipTick)
    }
    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
  }
  private fun scheduleTick(delay: Long) {
    handler.removeCallbacks(ownershipTick)
    if (startedActivities == 0 || synchronized(listeners) { listeners.isEmpty() }) return
    handler.postDelayed(ownershipTick, delay)
  }
  private fun ensureLifecycle() {
    if (lifecycleRegistered) return
    lifecycleRegistered = true
    val activity = AndroidHost.activity
    // The host Activity is already started when the first listener subscribes.
    if (activity.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) startedActivities = 1
    activity.application.registerActivityLifecycleCallbacks(lifecycle)
  }
  private var nextListener = 0

  init {
    // Outside a runtime, as in a unit test, nothing closes it.
    runCatching { RuntimeResources.register(this) }
  }

  /**
   * The runtime that made this object closed (a reload, or a restart): its listeners can't be
   * called any more, so the ownership tick stops and the lifecycle callbacks that kept this
   * object alive go. The next runtime makes its own.
   */
  override fun close() {
    synchronized(listeners) { listeners.clear() }
    handler.removeCallbacks(ownershipTick)
    if (lifecycleRegistered) {
      lifecycleRegistered = false
      startedActivities = 0
      runCatching { (AndroidHost.context.applicationContext as Application).unregisterActivityLifecycleCallbacks(lifecycle) }
    }
  }
  private val owned = mutableMapOf<String, Purchase>()
  private var buying: ((BillingResult, List<Purchase>?) -> Unit)? = null
  private val client by lazy {
    BillingClient.newBuilder(AndroidHost.activity.applicationContext)
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .setListener { result, purchases ->
        val completion = buying
        buying = null
        completion?.invoke(result, purchases)
        synchronized(listeners) { listeners.values.toList() }.forEach { it.callAndForget() }
      }.build()
  }
  override fun configure(catalog: String, externalVerification: Boolean) {
    val json = JSONObject(catalog)
    this.catalog = json.keys().asSequence().associateWith { json.getString(it) }
    this.externalVerification = externalVerification
  }
  private suspend fun connect() = connectLock.withLock {
    if (!client.isReady) withTimeout(30_000) {
      suspendCancellableCoroutine<Unit> { continuation ->
        client.startConnection(object : BillingClientStateListener {
          override fun onBillingSetupFinished(result: BillingResult) {
            if (!continuation.isActive) return
            if (result.responseCode == BillingClient.BillingResponseCode.OK) continuation.resume(Unit)
            else continuation.resumeWithException(IllegalStateException("Play Billing unavailable: ${result.responseCode}"))
          }
          override fun onBillingServiceDisconnected() {}
        })
      }
    }
  }
  private fun type(id: String) = if (catalog[id] == "subscription") BillingClient.ProductType.SUBS else BillingClient.ProductType.INAPP
  private suspend fun details(ids: List<String>): List<ProductDetails> {
    val all = mutableListOf<ProductDetails>()
    for ((kind, group) in ids.filter { catalog.containsKey(it) }.groupBy { type(it) }) {
      val params = QueryProductDetailsParams.newBuilder().setProductList(group.map {
        QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(kind).build()
      }).build()
      all += suspendCancellableCoroutine<List<ProductDetails>> { continuation ->
        client.queryProductDetailsAsync(params) { result, products ->
          if (continuation.isActive) {
            if (result.responseCode == BillingClient.BillingResponseCode.OK) continuation.resume(products.productDetailsList)
            else continuation.resumeWithException(IllegalStateException("Play products unavailable: ${result.responseCode}"))
          }
        }
      }
    }
    return all
  }
  override fun products(ids: Array<String>): Promise<String> = Promise.async {
    withContext(Dispatchers.Main) {
      connect()
      JSONArray(details(ids.toList()).map { product ->
        val offer = product.oneTimePurchaseOfferDetails
        val phase = product.subscriptionOfferDetails?.firstOrNull()?.pricingPhases?.pricingPhaseList?.lastOrNull()
        JSONObject().put("id", product.productId).put("title", product.title).put("description", product.description)
          .put("price", offer?.formattedPrice ?: phase?.formattedPrice ?: "")
          .put("currency", offer?.priceCurrencyCode ?: phase?.priceCurrencyCode ?: "")
      }).toString()
    }
  }
  /** App-owned public licensing key: res/values/strings.xml, flyck_billing_public_key. */
  private fun verified(purchase: Purchase): Boolean {
    val context = AndroidHost.activity.applicationContext
    if (JSONObject(purchase.originalJson).optString("packageName") != context.packageName) return false
    val resource = context.resources.getIdentifier("flyck_billing_public_key", "string", context.packageName)
    if (resource == 0) {
      require(externalVerification) { "Set flyck_billing_public_key or configure purchases.verify." }
      return false
    }
    return runCatching {
      val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.decode(context.getString(resource), Base64.DEFAULT)))
      Signature.getInstance("SHA1withRSA").run {
        initVerify(key)
        update(purchase.originalJson.toByteArray(Charsets.UTF_8))
        verify(Base64.decode(purchase.signature, Base64.DEFAULT))
      }
    }.getOrDefault(false)
  }
  private suspend fun ownership(): List<JSONObject> {
    val purchases = mutableListOf<Purchase>()
    for (kind in listOf(BillingClient.ProductType.INAPP, BillingClient.ProductType.SUBS)) {
      purchases += suspendCancellableCoroutine<List<Purchase>> { continuation ->
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(kind).build()) { result, values ->
          if (continuation.isActive) {
            if (result.responseCode == BillingClient.BillingResponseCode.OK) continuation.resume(values)
            else continuation.resumeWithException(IllegalStateException("Play ownership unavailable: ${result.responseCode}"))
          }
        }
      }
    }
    owned.clear()
    val records = mutableListOf<JSONObject>()
    for (purchase in purchases) {
      if (purchase.purchaseState != Purchase.PurchaseState.PURCHASED) continue
      if (purchase.products.none { catalog.containsKey(it) }) continue
      owned[purchase.purchaseToken] = purchase
      val valid = verified(purchase)
      for (product in purchase.products.filter { catalog.containsKey(it) }) {
        val receipt = JSONObject().put("data", purchase.originalJson).put("signature", purchase.signature).toString()
        records += JSONObject().put("id", purchase.purchaseToken).put("productId", product).put("receipt", receipt).put("verified", valid)
      }
    }
    return records
  }
  override fun current(): Promise<String> = Promise.async {
    withContext(Dispatchers.Main) { connect(); JSONArray(ownership()).toString() }
  }
  override fun restore(): Promise<String> = current()
  override fun buy(id: String): Promise<String> = Promise.async {
    withContext(Dispatchers.Main) {
      connect()
      require(catalog.containsKey(id)) { "Unknown purchase product: $id" }
      check(buying == null) { "A purchase is already open" }
      if (catalog[id] == "consumable") {
        val records = ownership()
        if (records.any { it.getString("productId") == id }) {
          return@withContext JSONObject().put("status", "purchased").put("transactions", JSONArray(records)).toString()
        }
      }
      val product = details(listOf(id)).firstOrNull() ?: error("Product $id is unavailable")
      val parameter = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product)
      product.subscriptionOfferDetails?.firstOrNull()?.let { parameter.setOfferToken(it.offerToken) }
      val status = suspendCancellableCoroutine<String> { continuation ->
        buying = { result, values ->
          if (continuation.isActive) {
            when (result.responseCode) {
              BillingClient.BillingResponseCode.USER_CANCELED -> continuation.resume("cancelled")
              BillingClient.BillingResponseCode.OK -> continuation.resume(if (values.orEmpty().any { it.purchaseState == Purchase.PurchaseState.PURCHASED && it.products.contains(id) }) "purchased" else "pending")
              else -> continuation.resumeWithException(IllegalStateException("Play purchase failed: ${result.responseCode}"))
            }
          }
        }
        continuation.invokeOnCancellation { buying = null }
        val result = client.launchBillingFlow(AndroidHost.activity, BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(parameter.build())).build())
        if (result.responseCode != BillingClient.BillingResponseCode.OK) {
          buying = null
          continuation.resumeWithException(IllegalStateException("Play purchase could not open: ${result.responseCode}"))
        }
      }
      JSONObject().put("status", status).put("transactions", JSONArray(ownership())).toString()
    }
  }
  override fun finish(id: String): Promise<Unit> = Promise.async {
    withContext(Dispatchers.Main) {
      connect()
      val purchase = owned[id] ?: return@withContext
      if (purchase.products.any { catalog[it] == "consumable" }) {
        suspendCancellableCoroutine<Unit> { continuation ->
          client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(id).build()) { result, _ ->
            if (continuation.isActive) {
              if (result.responseCode == BillingClient.BillingResponseCode.OK) continuation.resume(Unit)
              else continuation.resumeWithException(IllegalStateException("Play consume failed: ${result.responseCode}"))
            }
          }
        }
      } else if (!purchase.isAcknowledged) {
        suspendCancellableCoroutine<Unit> { continuation ->
          client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(id).build()) { result ->
            if (continuation.isActive) {
              if (result.responseCode == BillingClient.BillingResponseCode.OK) continuation.resume(Unit)
              else continuation.resumeWithException(IllegalStateException("Play acknowledge failed: ${result.responseCode}"))
            }
          }
        }
      }
    }
  }
  override fun manageSubscriptions(): Promise<Unit> = Promise.async {
    withContext(Dispatchers.Main) { AndroidHost.activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/account/subscriptions?package=${AndroidHost.activity.packageName}"))) }
  }
  override fun addListener(changed: Callback<() -> Unit>): PurchasesSubscription {
    val id = synchronized(listeners) { val id = nextListener++; listeners[id] = changed; id }
    handler.post {
      ensureLifecycle()
      scheduleTick(30_000)
    }
    return PurchasesSubscription(Callback.native {
      val empty = synchronized(listeners) { listeners.remove(id); listeners.isEmpty() }
      if (empty) handler.removeCallbacks(ownershipTick)
      Unit
    })
  }
  companion object : HybridPurchasesSpec.Companion { override fun constructor() = HybridPurchases() }
}

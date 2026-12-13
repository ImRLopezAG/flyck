package com.margelo.nitro.bluetooth

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import java.util.UUID

/** An error whose message starts with the code the JavaScript side reads. */
private class BluetoothException(code: String, message: String) : Exception("$code: $message")

/** The Client Characteristic Configuration descriptor, which turns notifications on and off. */
private val CCCD: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

private fun properties(value: Int): Array<String> =
  listOfNotNull(
    "read".takeIf { value and BluetoothGattCharacteristic.PROPERTY_READ != 0 },
    "write".takeIf { value and BluetoothGattCharacteristic.PROPERTY_WRITE != 0 },
    "writeWithoutResponse".takeIf { value and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE != 0 },
    "notify".takeIf { value and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0 },
    "indicate".takeIf { value and BluetoothGattCharacteristic.PROPERTY_INDICATE != 0 },
  ).toTypedArray()

/**
 * One GATT operation. Android runs one at a time per connection and drops a second one started
 * before the first one's callback, so each link queues them.
 */
private class Operation(
  val kind: String,
  val key: String,
  val start: (BluetoothGatt) -> Boolean,
  val resolve: (Any?) -> Unit,
  val reject: (Throwable) -> Unit,
)

/** One connection and its queue. Touched on the main thread only. */
private class Link(val id: String, var onDisconnect: ((String) -> Unit)?) {
  var gatt: BluetoothGatt? = null
  var connecting: Promise<Unit>? = null
  var connected = false
  var requestedDisconnect = false
  val disconnecting = mutableListOf<Promise<Unit>>()
  val queue = ArrayDeque<Operation>()
  var current: Operation? = null
  val listeners = mutableMapOf<String, (ArrayBuffer) -> Unit>()

  fun failAll(error: Throwable) {
    connecting?.reject(error)
    connecting = null
    current?.reject?.invoke(error)
    current = null
    while (queue.isNotEmpty()) queue.removeFirst().reject(error)
    listeners.clear()
    for (promise in disconnecting) promise.resolve(Unit)
    disconnecting.clear()
  }
}

private fun key(service: String, characteristic: String) = "$service/$characteristic"

/**
 * Bluetooth LE central role through the framework `BluetoothGatt`, without Google Play Services.
 * GATT callbacks arrive on a binder thread and are moved to the main thread, where every link and
 * queue lives.
 */
@SuppressLint("MissingPermission")
class HybridBluetooth : HybridBluetoothSpec(), AutoCloseable {
  private val main = Handler(Looper.getMainLooper())
  private val links = mutableMapOf<String, Link>()
  private val stateListeners = mutableMapOf<Double, (BluetoothState) -> Unit>()
  private var nextListener = 0.0
  private var receiver: BroadcastReceiver? = null
  private var scan: ScanCallback? = null

  init {
    runCatching { RuntimeResources.register(this) }
  }

  private val context: Context
    get() = AndroidHost.context

  private val adapter: BluetoothAdapter?
    get() =
      if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) null
      else (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  private fun allowed(permission: String) = context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private val canConnect: Boolean
    get() = Build.VERSION.SDK_INT < 31 || allowed(Manifest.permission.BLUETOOTH_CONNECT)

  private val canScan: Boolean
    get() =
      if (Build.VERSION.SDK_INT >= 31) allowed(Manifest.permission.BLUETOOTH_SCAN)
      else allowed(Manifest.permission.ACCESS_FINE_LOCATION)

  private fun onMain(body: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) body() else main.post(body)
  }

  private fun stateOf(adapterState: Int?): BluetoothState =
    when {
      adapterState == null -> BluetoothState.UNSUPPORTED
      !canConnect -> BluetoothState.UNAUTHORIZED
      adapterState == BluetoothAdapter.STATE_ON -> BluetoothState.POWEREDON
      adapterState == BluetoothAdapter.STATE_OFF -> BluetoothState.POWEREDOFF
      else -> BluetoothState.RESETTING
    }

  override fun state(): BluetoothState {
    val radio = adapter ?: return BluetoothState.UNSUPPORTED
    return if (canConnect) stateOf(radio.state) else BluetoothState.UNAUTHORIZED
  }

  /** Throws the error that keeps Bluetooth from running now. */
  private fun requireReady(needScan: Boolean): BluetoothAdapter {
    val adapter = adapter ?: throw BluetoothException("unsupported", "This device has no Bluetooth LE.")
    if (!canConnect || (needScan && !canScan))
      throw BluetoothException("permission-denied", "Bluetooth access is not allowed.")
    if (adapter.state != BluetoothAdapter.STATE_ON) throw BluetoothException("powered-off", "Bluetooth is turned off.")
    return adapter
  }

  override fun addStateListener(listener: Callback<(state: BluetoothState) -> Unit>): Double {
    val id = ++nextListener
    onMain {
      stateListeners[id] = { listener.callAndForget(it) }
      if (receiver == null) {
        val next =
          object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
              val raw = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)
              val state = stateOf(raw)
              for (each in stateListeners.values.toList()) each(state)
              if (raw == BluetoothAdapter.STATE_OFF || raw == BluetoothAdapter.STATE_TURNING_OFF) radioOff()
            }
          }
        context.registerReceiver(next, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
        receiver = next
      }
    }
    return id
  }

  override fun removeStateListener(id: Double) {
    onMain {
      stateListeners.remove(id)
      if (stateListeners.isEmpty()) unregisterReceiver()
    }
  }

  private fun unregisterReceiver() {
    receiver?.let { runCatching { context.unregisterReceiver(it) } }
    receiver = null
  }

  /** The radio went off: scans and links end, which Android reports for neither. */
  private fun radioOff() {
    scan = null
    for (link in links.values.toList()) drop(link, "Bluetooth turned off.")
  }

  override fun startScan(
    options: NativeScanOptions,
    onAdvertisement: Callback<(advertisement: NativeAdvertisement) -> Unit>,
    onError: Callback<(message: String) -> Unit>,
  ) {
    onMain {
      try {
        val scanner =
          requireReady(needScan = true).bluetoothLeScanner
            ?: throw BluetoothException("powered-off", "Bluetooth is turned off.")
        scan?.let { runCatching { scanner.stopScan(it) } }
        val callback =
          object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
              val record = result.scanRecord
              val manufacturer = record?.manufacturerSpecificData
              val bytes =
                if (manufacturer == null || manufacturer.size() == 0) null
                else {
                  // The company id comes first, little-endian, as iOS reports it.
                  val company = manufacturer.keyAt(0)
                  byteArrayOf((company and 0xff).toByte(), (company shr 8 and 0xff).toByte()) + manufacturer.valueAt(0)
                }
              onAdvertisement.callAndForget(
                NativeAdvertisement(
                  id = result.device.address,
                  name = record?.deviceName ?: runCatching { result.device.name }.getOrNull(),
                  rssi = result.rssi.toDouble(),
                  serviceUuids = record?.serviceUuids?.map { it.uuid.toString().lowercase() }?.toTypedArray() ?: emptyArray(),
                  manufacturerData = bytes?.let { ArrayBuffer.copy(it) },
                )
              )
            }

            override fun onScanFailed(errorCode: Int) {
              main.post { if (scan === this) scan = null }
              val reason =
                when (errorCode) {
                  SCAN_FAILED_ALREADY_STARTED -> "busy: A scan is already running."
                  SCAN_FAILED_FEATURE_UNSUPPORTED -> "unsupported: This device cannot scan for Bluetooth LE."
                  // Android also refuses more than five scan starts in 30 seconds this way, without saying so.
                  else -> "gatt: The scan failed (error $errorCode)."
                }
              onError.callAndForget(reason)
            }
          }
        val filters = options.services.map { ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(it)).build() }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scanner.startScan(filters, settings, callback)
        scan = callback
      } catch (error: Exception) {
        onError.callAndForget(error.message ?: error.javaClass.simpleName)
      }
    }
  }

  override fun stopScan() {
    onMain {
      val callback = scan ?: return@onMain
      scan = null
      runCatching { adapter?.bluetoothLeScanner?.stopScan(callback) }
    }
  }

  override fun connect(id: String, timeoutMs: Double, onDisconnect: Callback<(message: String) -> Unit>): Promise<Unit> {
    val promise = Promise<Unit>()
    onMain {
      try {
        val adapter = requireReady(needScan = false)
        if (!BluetoothAdapter.checkBluetoothAddress(id)) throw BluetoothException("not-found", "$id is not a peripheral id.")
        links[id]?.let { link ->
          if (link.connecting != null) throw BluetoothException("busy", "A connection to $id is already starting.")
          link.onDisconnect = { onDisconnect.callAndForget(it) }
          promise.resolve(Unit)
          return@onMain
        }
        val link = Link(id) { onDisconnect.callAndForget(it) }
        link.connecting = promise
        val device: BluetoothDevice = adapter.getRemoteDevice(id)
        link.gatt = device.connectGatt(context, false, callback(link), BluetoothDevice.TRANSPORT_LE)
        links[id] = link
        main.postDelayed({
          if (link.connecting == null || links[id] !== link) return@postDelayed
          link.onDisconnect = null
          drop(link, "No connection to $id within ${timeoutMs.toLong()} ms.", code = "timeout")
        }, timeoutMs.toLong())
      } catch (error: Exception) {
        promise.reject(error)
      }
    }
    return promise
  }

  /** Ends a link now: closes its GATT client and fails what waited on it. */
  private fun drop(link: Link, message: String, code: String = "disconnected") {
    if (links[link.id] === link) links.remove(link.id)
    link.gatt?.let {
      runCatching { it.disconnect() }
      runCatching { it.close() }
    }
    link.gatt = null
    link.failAll(BluetoothException(code, message))
    val callback = link.onDisconnect
    link.onDisconnect = null
    callback?.invoke(if (link.requestedDisconnect) "" else message)
  }

  override fun disconnect(id: String): Promise<Unit> {
    val promise = Promise<Unit>()
    onMain {
      val link = links[id]
      if (link == null) {
        promise.resolve(Unit)
        return@onMain
      }
      link.requestedDisconnect = true
      link.disconnecting.add(promise)
      val gatt = link.gatt
      if (gatt == null || !link.connected) drop(link, "Disconnected.")
      else {
        gatt.disconnect()
        // Some stacks never report the disconnect; close the client anyway after a moment.
        main.postDelayed({ if (links[id] === link) drop(link, "Disconnected.") }, 2_000)
      }
    }
    return promise
  }

  private fun callback(link: Link) =
    object : BluetoothGattCallback() {
      override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
        main.post {
          if (links[link.id] !== link) return@post
          if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
            link.connected = true
            link.connecting?.resolve(Unit)
            link.connecting = null
          } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
            val wasConnecting = link.connecting != null
            // A connect that fails rejects its promise; onDisconnect is for links that were up.
            if (wasConnecting) link.onDisconnect = null
            val message =
              if (wasConnecting) "The connection failed (status $status)."
              else "The peripheral disconnected (status $status)."
            drop(link, message, code = if (wasConnecting) "gatt" else "disconnected")
          }
        }
      }

      override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
        main.post {
          val services =
            gatt.services.map { service ->
              NativeService(
                uuid = service.uuid.toString().lowercase(),
                characteristics =
                  service.characteristics
                    .map { NativeCharacteristic(it.uuid.toString().lowercase(), properties(it.properties)) }
                    .toTypedArray(),
              )
            }
          finish(link, "discover", null, status, services.toTypedArray())
        }
      }

      @Deprecated("Deprecated in Java")
      override fun onCharacteristicRead(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
        if (Build.VERSION.SDK_INT >= 33) return
        @Suppress("DEPRECATION") val value = characteristic.value ?: ByteArray(0)
        main.post { finish(link, "read", keyOf(characteristic), status, ArrayBuffer.copy(value)) }
      }

      override fun onCharacteristicRead(
        gatt: BluetoothGatt,
        characteristic: BluetoothGattCharacteristic,
        value: ByteArray,
        status: Int,
      ) {
        main.post { finish(link, "read", keyOf(characteristic), status, ArrayBuffer.copy(value)) }
      }

      override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
        main.post { finish(link, "write", keyOf(characteristic), status, Unit) }
      }

      override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
        main.post { finish(link, "notify", keyOf(descriptor.characteristic), status, Unit) }
      }

      @Deprecated("Deprecated in Java")
      override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
        if (Build.VERSION.SDK_INT >= 33) return
        @Suppress("DEPRECATION") val value = characteristic.value ?: ByteArray(0)
        deliver(link, characteristic, value)
      }

      override fun onCharacteristicChanged(
        gatt: BluetoothGatt,
        characteristic: BluetoothGattCharacteristic,
        value: ByteArray,
      ) {
        deliver(link, characteristic, value)
      }
    }

  private fun keyOf(characteristic: BluetoothGattCharacteristic) =
    key(characteristic.service.uuid.toString().lowercase(), characteristic.uuid.toString().lowercase())

  private fun deliver(link: Link, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
    val copy = value.copyOf()
    main.post { link.listeners[keyOf(characteristic)]?.invoke(ArrayBuffer.copy(copy)) }
  }

  /** Settles the running operation when the callback is its own, then starts the next one. */
  private fun finish(link: Link, kind: String, key: String?, status: Int, value: Any?) {
    val current = link.current ?: return
    if (current.kind != kind || (key != null && current.key != key)) return
    link.current = null
    if (status == BluetoothGatt.GATT_SUCCESS) current.resolve(value)
    else current.reject(BluetoothException("gatt", "The ${current.kind} failed (status $status)."))
    next(link)
  }

  private fun next(link: Link) {
    if (link.current != null) return
    val gatt = link.gatt ?: return
    while (link.queue.isNotEmpty()) {
      val operation = link.queue.removeFirst()
      val started =
        try {
          operation.start(gatt)
        } catch (error: Exception) {
          operation.reject(error)
          continue
        }
      if (started) {
        link.current = operation
        return
      }
      operation.reject(BluetoothException("busy", "Android refused to start the ${operation.kind}."))
    }
  }

  private fun <T> enqueue(
    promise: Promise<T>,
    id: String,
    kind: String,
    key: String,
    start: (BluetoothGatt) -> Boolean,
  ): Promise<T> {
    onMain {
      val link = links[id]
      if (link == null || !link.connected || link.gatt == null) {
        promise.reject(BluetoothException("not-connected", "$id is not connected."))
        return@onMain
      }
      @Suppress("UNCHECKED_CAST")
      link.queue.addLast(Operation(kind, key, start, { promise.resolve(it as T) }, { promise.reject(it) }))
      next(link)
    }
    return promise
  }

  private fun characteristic(gatt: BluetoothGatt, service: String, characteristic: String): BluetoothGattCharacteristic {
    val found =
      gatt.getService(UUID.fromString(service))
        ?: throw BluetoothException("not-found", "No service $service; call services() first.")
    return found.getCharacteristic(UUID.fromString(characteristic))
      ?: throw BluetoothException("not-found", "No characteristic $characteristic in service $service.")
  }

  override fun discover(id: String): Promise<Array<NativeService>> =
    enqueue(Promise(), id, "discover", "") { it.discoverServices() }

  override fun read(id: String, service: String, characteristic: String): Promise<ArrayBuffer> =
    enqueue(Promise(), id, "read", key(service, characteristic)) { gatt ->
      gatt.readCharacteristic(characteristic(gatt, service, characteristic))
    }

  override fun write(
    id: String,
    service: String,
    characteristic: String,
    value: ArrayBuffer,
    withResponse: Boolean,
  ): Promise<Unit> {
    // Copied now: the buffer belongs to JavaScript and may change after this call returns.
    val bytes = value.toByteArray()
    val type =
      if (withResponse) BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT else BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
    return enqueue(Promise(), id, "write", key(service, characteristic)) { gatt ->
      val target = characteristic(gatt, service, characteristic)
      if (Build.VERSION.SDK_INT >= 33) {
        gatt.writeCharacteristic(target, bytes, type) == BluetoothGatt.GATT_SUCCESS
      } else {
        target.writeType = type
        @Suppress("DEPRECATION")
        target.value = bytes
        @Suppress("DEPRECATION")
        gatt.writeCharacteristic(target)
      }
    }
  }

  override fun startNotifications(
    id: String,
    service: String,
    characteristic: String,
    onValue: Callback<(value: ArrayBuffer) -> Unit>,
  ): Promise<Unit> {
    onMain { links[id]?.listeners?.put(key(service, characteristic)) { onValue.callAndForget(it) } }
    return setNotify(id, service, characteristic, true)
  }

  override fun stopNotifications(id: String, service: String, characteristic: String): Promise<Unit> {
    val promise = Promise<Unit>()
    onMain {
      val link = links[id]
      link?.listeners?.remove(key(service, characteristic))
      // Stopping on a link that is gone has nothing left to stop.
      if (link == null || !link.connected) promise.resolve(Unit)
      else setNotify(id, service, characteristic, false, promise)
    }
    return promise
  }

  private fun setNotify(
    id: String,
    service: String,
    characteristic: String,
    on: Boolean,
    promise: Promise<Unit> = Promise(),
  ): Promise<Unit> =
    enqueue(promise, id, "notify", key(service, characteristic)) { gatt ->
      val target = characteristic(gatt, service, characteristic)
      if (!gatt.setCharacteristicNotification(target, on)) return@enqueue false
      val descriptor =
        target.getDescriptor(CCCD)
          ?: throw BluetoothException("gatt", "Characteristic $characteristic has no notification descriptor.")
      val indicate = target.properties and BluetoothGattCharacteristic.PROPERTY_INDICATE != 0 &&
        target.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY == 0
      val value =
        when {
          !on -> BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
          indicate -> BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
          else -> BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        }
      if (Build.VERSION.SDK_INT >= 33) {
        gatt.writeDescriptor(descriptor, value) == BluetoothGatt.GATT_SUCCESS
      } else {
        @Suppress("DEPRECATION")
        descriptor.value = value
        @Suppress("DEPRECATION")
        gatt.writeDescriptor(descriptor)
      }
    }

  override fun closeAll() {
    onMain { closeNow() }
  }

  private fun closeNow() {
    scan?.let { callback -> runCatching { adapter?.bluetoothLeScanner?.stopScan(callback) } }
    scan = null
    for (link in links.values.toList()) {
      link.onDisconnect = null
      drop(link, "Bluetooth closed.")
    }
    stateListeners.clear()
    unregisterReceiver()
  }

  /** The runtime that made this object closed: scans stop and links close. */
  override fun close() {
    onMain { closeNow() }
  }

  companion object : HybridBluetoothSpec.Companion {
    override fun constructor() = HybridBluetooth()
  }
}

package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.AndroidHost
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class HybridNotifications : HybridNotificationsSpec() {
  /** Asks for `POST_NOTIFICATIONS` on Android 13 and later; earlier versions grant it at install. */
  override fun requestPermission(): Promise<NotificationPermission> =
    Promise.async {
      val context = AndroidHost.context
      LocalNotifications.ensureChannels(context)
      val granted =
        if (Build.VERSION.SDK_INT < 33 ||
          ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        ) {
          NotificationManagerCompat.from(context).areNotificationsEnabled()
        } else {
          askForPermission()
        }
      if (granted) NotificationPermission.GRANTED else NotificationPermission.DENIED
    }

  /** Shows the prompt through the shared helper, which records the ask so `permissions` can tell blocked from undetermined. */
  private suspend fun askForPermission(): Boolean =
    PermissionRequests.ask(arrayOf(Manifest.permission.POST_NOTIFICATIONS))[Manifest.permission.POST_NOTIFICATIONS] == true

  /**
   * The FCM token, read through reflection: firebase-messaging is on the app's classpath only
   * when `setup` turned FCM on.
   */
  override fun getPushToken(): Promise<PushToken> =
    Promise.async {
      val token =
        withContext(Dispatchers.IO) {
          val messaging =
            try {
              Class.forName("com.google.firebase.messaging.FirebaseMessaging")
            } catch (_: ClassNotFoundException) {
              throw Error(UNAVAILABLE)
            }
          val instance =
            try {
              messaging.getMethod("getInstance").invoke(null)
            } catch (error: java.lang.reflect.InvocationTargetException) {
              // FirebaseApp is not initialized without google-services.json.
              throw Error("$UNAVAILABLE (${error.targetException.message})")
            }
          val task = messaging.getMethod("getToken").invoke(instance)
          val tasks = Class.forName("com.google.android.gms.tasks.Tasks")
          val taskClass = Class.forName("com.google.android.gms.tasks.Task")
          try {
            tasks.getMethod("await", taskClass).invoke(null, task) as String
          } catch (error: java.lang.reflect.InvocationTargetException) {
            throw Error("Could not get the FCM token: ${error.targetException.message}")
          }
        }
      FlyckPush.receiveToken(AndroidHost.context, token)
      PushToken(PushTokenType.FCM, token)
    }

  override fun addTokenListener(listener: Callback<(token: PushToken) -> Unit>): PushTokenSubscription {
    val id = FlyckPush.add { token -> listener.callAndForget(PushToken(PushTokenType.FCM, token)) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { FlyckPush.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return PushTokenSubscription(remove)
  }

  override fun schedule(request: NativeNotificationRequest): Promise<Unit> =
    Promise.async { LocalNotifications.schedule(AndroidHost.context, request) }

  override fun cancel(id: String) {
    LocalNotifications.cancel(AndroidHost.context, id)
  }

  override fun clearConversation(id: String) {
    ConversationNotifications.clear(AndroidHost.context, id)
  }

  override fun finishReply(notificationId: String, text: String?) {
    ConversationNotifications.finishReply(AndroidHost.context, notificationId, text)
  }

  // notifications-routing — begin
  override fun addForegroundListener(
    listener: Callback<(notification: NativeForegroundNotification) -> Unit>,
  ): PushTokenSubscription {
    val id = ForegroundNotifications.add { notification -> listener.callAndForget(notification) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { ForegroundNotifications.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return PushTokenSubscription(remove)
  }

  override fun presentForeground(requestId: String, presentation: String) {
    ForegroundNotifications.answer(requestId, presentation)
  }

  override fun addResponseListener(listener: Callback<(response: NativeNotificationResponse) -> Unit>): PushTokenSubscription {
    val id = NotificationResponses.add { response -> listener.callAndForget(response) }
    // Also removed when this runtime closes, so a reload leaves no listener behind.
    val dispose = RuntimeListeners.add { NotificationResponses.remove(id) }
    val remove: Callback<() -> Unit> =
      Callback.native {
        dispose()
        Unit
      }
    return PushTokenSubscription(remove)
  }
  // notifications-routing — end

  // notifications-silent — begin
  override fun setSilentHandler(
    onPush: Callback<(pushId: String, data: String) -> Unit>,
    onExpire: Callback<(pushId: String) -> Unit>,
  ) {
    val push: (String, String) -> Unit = { pushId, data -> onPush.callAndForget(pushId, data) }
    onMain { SilentPushDispatcher.setHandler(push) { pushId -> onExpire.callAndForget(pushId) } }
    // The next runtime sets its own; until then, a push finds no handler instead of a closed runtime.
    RuntimeListeners.add { onMain { SilentPushDispatcher.clearHandler(push) } }
  }

  override fun completeSilent(pushId: String, success: Boolean) = onMain { SilentPushDispatcher.complete(pushId, success) }

  private fun onMain(work: () -> Unit) {
    if (Looper.myLooper() === Looper.getMainLooper()) work() else Handler(Looper.getMainLooper()).post(work)
  }
  // notifications-silent — end

  /** Android launchers count notifications themselves; a notification's `badge` sets its count. */
  override fun setBadge(count: Double): Promise<Unit> = Promise.resolved(Unit)

  companion object : HybridNotificationsSpec.Companion {
    private const val UNAVAILABLE =
      "Push is unavailable: FCM is not configured. Set android.provider to \"fcm\" in the notifications plugin and run flyck setup."

    override fun constructor() = HybridNotifications()
  }
}

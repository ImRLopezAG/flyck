// Copied into the app by `flyck setup` when the notifications plugin's android.provider
// is "fcm". It compiles in the app, which `setup` gives the firebase-messaging dependency, and
// hands tokens and messages to flyck's native module. Run `setup` again after upgrading.
package dev.flyck.fcm

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.margelo.nitro.flyck_notifications.FlyckPush

class FlyckMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    FlyckPush.receiveToken(this, token)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    FlyckPush.receiveMessage(this, message.data, message.notification?.title, message.notification?.body)
  }
}

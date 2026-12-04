// Copied into the app by `nitro-router setup` when the notifications plugin's android.provider
// is "fcm". It compiles in the app, which `setup` gives the firebase-messaging dependency, and
// hands tokens and messages to nitro-router's native module. Run `setup` again after upgrading.
package dev.nitrorouter.fcm

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.margelo.nitro.nitrorouter.NitroRouterPush

class NitroRouterMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    NitroRouterPush.receiveToken(this, token)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    NitroRouterPush.receiveMessage(this, message.data, message.notification?.title, message.notification?.body)
  }
}

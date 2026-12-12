---
"@flyck/notifications": minor
---

Add message notifications. A `conversation` on `schedule` shows the notification the way a messaging app's does. On Android it's a `MessagingStyle` notification with each sender's name and picture, backed by a long-lived conversation shortcut, so it's listed under Conversations in the shade. On iOS it's a communication notification built from a donated `INSendMessageIntent`, threaded per chat. Each new message is added to the chat's notification. After a reply's `onAction` returns, the notification shows the reply as the user's message, which ends Android's reply spinner. `clearConversation(id)` removes a chat's notifications when it opens. Foreground handlers and `onAction` get the `conversationId`. FCM data messages with a `conversation` key show as conversations. The plugin's new `ios.communicationNotifications` option writes the Communication Notifications entitlement and `NSUserActivityTypes`.

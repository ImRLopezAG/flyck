---
"@flyck/notifications": patch
"@flyck/activity": patch
---

A `*.notification.tsx` view's `<Image src>` takes a base64 `data:` URL, and the new `notificationImage(image)` turns a bundled image (`import avatar from "./maya.png"`) into one, as conversation avatars are sent. A notification view can now show the app's own avatars instead of web URLs.

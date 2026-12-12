---
"@flyck/device": minor
---

A new device module, `@flyck/device/location`, reads the device position: `getCurrentPosition({ accuracy, maximumAge, timeout })` and `watchPosition(callback, { accuracy, distanceInterval, timeInterval })`, with five accuracy levels from `lowest` to `best`. It uses `CLLocationManager` on iOS and the framework `LocationManager` on Android, without Google Play Services. Permission is asked through `@flyck/permissions`, a fix taken under approximate-only permission is marked `approximate`, and failures carry a `code` (`permission-denied`, `unavailable`, `timeout`). Like the other device modules, it is linked only into apps that import it.

# @flyck/permissions

Install with `flyck add permissions`.

## Options

List only what the app uses. Each option adds its iOS usage string and Android manifest entries in
`flyck setup`, and removing the option removes them again. Nothing is declared or asked for by
default.

```json
[
  "@flyck/permissions/plugin",
  { "camera": "Scan receipts.", "bluetooth": "Pair your heart-rate strap.", "nfc": "Read your transit card." }
]
```

| Option          | iOS                                                    | Android                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `camera`        | `NSCameraUsageDescription`                             | `CAMERA`                                                                                                                                                                                      |
| `microphone`    | `NSMicrophoneUsageDescription`                         | `RECORD_AUDIO`                                                                                                                                                                                |
| `photos`        | `NSPhotoLibraryUsageDescription`                       | `READ_MEDIA_IMAGES`, `READ_MEDIA_VISUAL_USER_SELECTED`, `READ_EXTERNAL_STORAGE` (≤ 32)                                                                                                        |
| `contacts`      | `NSContactsUsageDescription`                           | `READ_CONTACTS`                                                                                                                                                                               |
| `location`      | `NSLocationWhenInUseUsageDescription` (and `Always…`)  | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` (and `ACCESS_BACKGROUND_LOCATION`)                                                                                                           |
| `notifications` | —                                                      | `POST_NOTIFICATIONS`, unless `@flyck/notifications` declares it                                                                                                                               |
| `bluetooth`     | `NSBluetoothAlwaysUsageDescription`                    | `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT`; `BLUETOOTH`, `BLUETOOTH_ADMIN`, `ACCESS_FINE_LOCATION` (≤ 30, unless `location` asks for it); `bluetooth_le` feature not required |
| `nfc`           | `NFCReaderUsageDescription`, entitlement formats `TAG` | `NFC`; `nfc` feature not required                                                                                                                                                             |

`bluetooth` scans are marked `neverForLocation`, so the app can't derive location from them (beacon
apps need a different declaration). The NFC entitlement is written to the app's `.entitlements`
file, created when there is none; set it as the target's Code Signing Entitlements.

## Runtime

`permissions.check(name)` never prompts; `permissions.request(name)` prompts only for an
`undetermined` (or Android `denied`) permission. The names are `camera`, `microphone`, `photos`,
`contacts`, `location`, `locationAlways`, `notifications` and `bluetooth`.

`bluetooth` covers Bluetooth LE scanning and connecting: Core Bluetooth on iOS (asked without the
"turn on Bluetooth" alert), the nearby-devices permissions on Android 12 and later, and precise
location before Android 12, which the system requires for a scan. NFC has no runtime permission;
`@flyck/device/nfc` sessions show the system's own sheet on iOS.

### Migration

Adding `bluetooth` to `PermissionName` changes the native enum: apps on an older native build must
rebuild (`nitro-ui ios` / `nitro-ui android`) before calling `permissions.check("bluetooth")`. A
`Record<PermissionName, …>` in app code needs a `bluetooth` entry.

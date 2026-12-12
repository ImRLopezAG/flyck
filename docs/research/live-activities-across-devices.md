# Live activities across devices

Research note, December 2026. How the "live activity" surfaces on iOS and Android behave, what a
third-party app can reach on each, and what that means for one `@flyck/activity` API.

How the evidence was gathered:

- **Seen on a device** means seen in an emulator or simulator in this research: Android 17 (API 37,
  Google Play image `CE2A.260420.051.A2`) on new Pixel 10 and medium-phone AVDs, and iOS 27.2 on new
  iPhone 17 Pro (Dynamic Island) and iPhone 16e (notch) simulators. A throwaway Android app posted each
  kind of notification and logged the cutout geometry. A throwaway ActivityKit app with a widget
  extension started the Live Activities.
- **Docs** means official platform or OEM developer documentation.
- **Low confidence** means only press, forums, community code or reverse engineering. No OEM skin can
  be emulated, so every Samsung, Xiaomi, OPPO, vivo, Honor and Nothing finding below comes from
  documents, not from a device.

## Summary

| Surface                                          | Platform / skin                                | How an app reaches it                                                                           | What it shows                                                                                   | Third-party access                                                     | Confidence, source                                           |
| ------------------------------------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| Dynamic Island: compact, minimal, expanded       | iPhone 14 Pro and later, iPhone 15+            | ActivityKit `Activity.request` + widget extension `ActivityConfiguration`                       | App-drawn SwiftUI: leading/trailing, minimal glyph, expanded regions                            | Open to any app with a widget extension                                | High. Seen on a device + Apple docs                          |
| Lock Screen / banner / StandBy                   | All iPhones on iOS 16.1+, iPad                 | Same Live Activity, Lock Screen view                                                            | App-drawn card; banner on Home Screen for alert updates on non-island iPhones                   | Open                                                                   | High. Seen on a device (lock screen) + Apple docs            |
| Watch Smart Stack, CarPlay, Mac menu bar         | watchOS 11+, CarPlay, macOS 26                 | Same Live Activity; `.supplementalActivityFamilies([.small])`                                   | Small layout or one derived from compact                                                        | Open                                                                   | Medium. Apple docs only                                      |
| Now Playing                                      | iPhone island, Lock Screen, Control Center     | `AVAudioSession` playback + `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter`                  | System media player (art, title, scrubber, controls)                                            | Open; no Live Activity needed                                          | Medium. Apple docs + common knowledge; not tested here       |
| Live Update chip + promoted card                 | AOSP / Pixel, Android 16+                      | Ongoing notification, allowed style, `requestPromotedOngoing`, `POST_PROMOTED_NOTIFICATIONS`    | Status-bar chip (icon + short text or countdown), pinned expanded card in shade and lock screen | Open                                                                   | High. Seen on a device + Android docs                        |
| Media player (QS carousel)                       | AOSP / Pixel, Android 13+                      | `MediaSession` + `Notification.MediaStyle`                                                      | System media player in Quick Settings and shade; no status-bar chip                             | Open                                                                   | High. Seen on a device                                       |
| Now Bar + Live Notifications                     | Samsung One UI 7 / 8                           | One UI 8: Android 16 Live Updates. One UI 7: Samsung apps only. Media through `MediaSession`    | Pill on lock screen (Now Bar), status-bar chip                                                  | One UI 8 and later via Live Updates; One UI 7 closed                   | Low–medium. Press and Samsung community; no Samsung dev doc  |
| Focus notifications / HyperIsland (Super Island) | Xiaomi HyperOS 2 / 3 / 3.1                     | Private `miui.focus.param` JSON extra + permission by email; HyperOS 3.1 also maps Live Updates | Island summary and expanded states, shade card, lock screen, AOD                                | Gated (apply to Xiaomi); Live Updates path on 3.1 (press only)         | Medium (private API, Alibaba EMAS docs); low for 3.1 mapping |
| Fluid Cloud / Live Alerts                        | OPPO ColorOS, OnePlus OxygenOS 15+             | OPPO Open Platform templates via push, after OPPO approval                                      | Pill around the camera with templates (progress, match, highlight...)                           | Gated (contact OPPO)                                                   | Low–medium. Alibaba EMAS docs pointing to OPPO portal        |
| Origin Island (Atomic Island)                    | vivo OriginOS (China), OriginOS 6 global       | Private `notification.superx.*` extras + allow-list by email                                    | Pill around the camera, five templates                                                          | Gated; unlisted apps silently dropped; reported off on overseas builds | Low. Community issue trackers quoting vivo docs              |
| Magic Capsule                                    | Honor MagicOS 8+                               | Partner integrations; private `framework-magic` hooks seen in community code                    | Pill around the camera: timer, music, calls, partner apps                                       | Partner-only today                                                     | Low. Press and community code                                |
| Glyph Progress                                   | Nothing OS 4 (Android 16)                      | Android 16 Live Updates, mirrored automatically                                                 | Progress on the rear Glyph lights, plus stock chip                                              | Open via Live Updates                                                  | Low. Release notes via press                                 |
| Stock Live Updates                               | Motorola (Hello UI) and other near-stock skins | Android 16 Live Updates                                                                         | Stock chip and card                                                                             | Open                                                                   | Low. Assumed from AOSP; no Motorola source found             |

The pattern: iOS has one surface family with one API. Android has one open standard (Live Updates)
that every major skin is converging on, plus several private island APIs that are gated by OEM
approval. Media is separate on both platforms: a media session, not a live activity, is what puts
music in the island.

## iOS

### Presentations

A Live Activity is one `ActivityConfiguration` in the app's widget extension. It must supply every
presentation, and the system picks one per location:

- **Compact leading and trailing**: the island with one activity. Seen on the iPhone 17 Pro simulator:
  the car icon left of the camera, "6m" right of it.

  ![Compact Dynamic Island](media/live-activities/ios-island-compact.webp)

- **Minimal**: two activities from _different apps_. One stays attached to the island, the other
  detaches into a circle. Seen on the simulator by running a second copy of the test app. Two
  activities from the _same_ app did not produce minimal: the island showed one, and the Lock Screen
  stacked both.

  ![Minimal: attached and detached](media/live-activities/ios-island-minimal.webp)

  Apple's current docs add that "iPhone 18 Pro displays two simultaneous Live Activities in the
  Dynamic Island", each in compact form with reduced width, and that compact and minimal views can be
  width-limited in landscape, on "iPhone Duo" and with two activities. Views should read
  `isDynamicIslandLimitedInWidth`. This was not tested; the iPhone 18 Pro simulator here belongs to
  another agent.

- **Expanded**: long-press on the island, or an update that carries an alert. Seen on the simulator.

  ![Expanded Dynamic Island](media/live-activities/ios-island-expanded.webp)

- **Lock Screen**: also used for StandBy, for iPad, and as the banner on iPhones without an island.
  Seen on the simulator. The first time an app's activity reaches the Lock Screen, iOS 27 asks "Allow
  Live Activities from …?" under the card. `Activity.request` succeeds before the person answers, so
  `start` succeeding doesn't mean the activity will keep showing.

  ![Lock Screen with the first-run prompt](media/live-activities/ios-lockscreen-allow-prompt.webp)
  ![Two activities stacked on the Lock Screen](media/live-activities/ios-lockscreen-stack.webp)

- **Apple Watch Smart Stack, CarPlay, Mac menu bar**: the docs list "the Dynamic Island, CarPlay, the
  menu bar, on a paired Apple Watch". A `.supplementalActivityFamilies([.small, .medium])` modifier
  (iOS 18+) supplies the small layout; otherwise the system derives one from compact. Docs only.
- **iPad**: "Live Activities are available on iPhone, iPad, and the Mac". iPad shows the Lock Screen
  presentation; it has no island.

### iPhones without a Dynamic Island

On the iPhone 16e simulator (notch) the activity started normally, but nothing appears at the top of
the Home Screen: the notch has no presentation. The activity lives on the Lock Screen. Per the docs,
an update with an alert configuration shows the Lock Screen view as a banner "on devices that don't
support the Dynamic Island". So for a notch iPhone the presentations are Lock Screen plus alert
banners, never a persistent top-of-screen view.

![iPhone 16e: no island presentation](media/live-activities/ios-notch-no-island.webp)

### Limits

From Apple's ActivityKit docs:

- **Duration**: "active for up to eight hours"; after that it leaves the island immediately and
  "remains on the Lock Screen … for up to four additional hours", 12 hours at most.
- **Size**: static plus dynamic data "can't exceed a combined size of 4 KB", local updates and pushes
  alike.
- **Updates**: local updates from the app while it runs. Remote updates through APNs with
  `apns-push-type: liveactivity`, priority 5 or 10. "The system allows for a certain budget of
  ActivityKit push notifications per hour"; priority 10 counts against it. Apps that need more set
  `NSSupportsLiveActivitiesFrequentUpdates`. People can turn that off, and
  `ActivityAuthorizationInfo().frequentPushesEnabled` reports it (false on the simulator by default).
- **Push-to-start** (iOS 17.2+): a token from `pushToStartTokenUpdates` starts activities from the
  server, with no app launch. **Channels / broadcast push** (iOS 18+) update many devices at once.
- **Several activities**: "the exact number may depend on a variety of factors". Scheduled activities
  count toward the limit, and `relevanceScore` picks which one the island shows.
- **Staleness and dismissal**: `staleDate` marks content out of date; `end(_:dismissalPolicy:)`
  controls how long the final state stays on the Lock Screen.
- **Enablement**: people can turn Live Activities off per app (`areActivitiesEnabled`,
  `activityEnablementUpdates`).

### Music: Now Playing, not Live Activities

A music app reaches the island without ActivityKit. When an app plays audio with an
`AVAudioSession` in the playback category and publishes `MPNowPlayingInfoCenter.default().nowPlayingInfo`
with handlers on `MPRemoteCommandCenter`, iOS draws its own Now Playing UI in the Dynamic Island,
on the Lock Screen, in Control Center and on the Watch. Music apps get island presence this way; the
app draws none of it. A music app could also start a Live Activity, but it would duplicate the system
player, and Live Activities can't play audio. So for "music in the island like Spotify", flyck needs a
media session API, not a Live Activity option. (Medium confidence: Apple's MediaPlayer docs and common
practice; not tested here because the simulator had no audio session to show.)

## Android: AOSP and Pixel

### Live Updates (Android 16+)

The Android docs define a Live Update as a promoted ongoing notification. Requirements, quoted from
developer.android.com:

- Standard style, `BigTextStyle`, `CallStyle`, `ProgressStyle` or `MetricStyle` (not `MediaStyle`,
  not `InboxStyle`, not `MessagingStyle`).
- The manifest declares the normal permission `POST_PROMOTED_NOTIFICATIONS`.
- It requests promotion with `EXTRA_REQUEST_PROMOTED_ONGOING` or `setRequestPromotedOngoing(true)`.
- It is ongoing and has a content title.
- No custom `RemoteViews`, not a group summary, not colorized, and the channel is not `IMPORTANCE_MIN`.
- "OEMs can enforce additional criteria."
- Allowed uses: navigation, calls, rideshare, delivery, workouts, timers. Not allowed: ads, promotions,
  chat messages, alerts, upcoming events, shortcuts into the app.

`Notification.hasPromotableCharacteristics()` checks the structure;
`NotificationManager.canPostPromotedNotifications()` checks the permission and the user's per-app
switch; `Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS` opens that switch. Users can demote a
Live Update, and the docs say not to repost one the user dismissed.

**The status-bar chip.** Its text comes from `setShortCriticalText`, or from `setWhen` (at least two
minutes ahead it shows "5min"), or from a countdown chronometer. The chip is at most 96 dp wide. Text
under 7 characters shows whole. If less than half the text fits, the chip shows only the icon.

What the Android 17 emulator showed (Pixel 10 profile):

| Posted                                                                               | `hasPromotableCharacteristics` | Status bar                       |
| ------------------------------------------------------------------------------------ | ------------------------------ | -------------------------------- |
| Ongoing notification with `setProgress`, no promotion request                        | false                          | Small icon only                  |
| `MediaStyle` + `MediaSession`, playing                                               | false                          | Nothing; media player in QS      |
| Standard style, `CATEGORY_STOPWATCH`, countdown chronometer, promotion requested     | true                           | Chip with live countdown "04:54" |
| `CATEGORY_ALARM` on a high-importance channel, no promotion request                  | false                          | Heads-up + small icon            |
| flyck's own builder: `ProgressStyle`, promotion requested, no short text             | true                           | Chip with the icon only          |
| `ProgressStyle` with segments, points, tracker icon, `setShortCriticalText("6 min")` | true                           | Chip "6 min"                     |

![Status bar for each kind, top to bottom as in the table (rows 1–5)](media/live-activities/android-statusbar-by-type.webp)

![ProgressStyle chip](media/live-activities/android-chip-promoted.webp)

With several promoted notifications, the status bar showed one chip (the most recent). The shade
pinned the promoted cards above the rest, expanded and uncollapsible, with the media player in its
own block above them:

![Home with chip, shade, Quick Settings with the media player](media/live-activities/android-chip-shade-qs.webp)

The lock screen could not be captured reliably on the emulator (the screen dozed into AOD after
locking), so lock-screen and AOD placement on Android is from the docs.

Alarms: an ordinary alarm notification is not a Live Update. The system Clock app's timers use Live
Updates; an alarm that is ringing uses a full-screen intent. For a timer, the chronometer chip works
today; for a ringing alarm, flyck shouldn't try to promote anything.

### The chip and the cutout

The chip is drawn by System UI next to the clock, on the side of the status bar away from the
cutout. Changing the "Display cutout" emulation showed it moving and shrinking with the cutout:

![Chip with no cutout, corner hole, wide double notch, tall notch, corner right, waterfall](media/live-activities/android-chip-cutouts.webp)

With the wide centred notch (378 px), the space left of the notch was too small and the chip dropped
"6 min" and kept only the icon. The cutout decides how much text the chip shows, not the app. Keep
short text to about 5 characters ("6 min", "12:04", "3/10") and make the small icon meaningful on its
own.

## Android: OEM skins

None of these can be emulated. Everything here is documentation or lower.

### Samsung One UI 7 and 8: Now Bar and Live Notifications

- **One UI 7** (Android 15) added Live Notifications and the Now Bar, a pill at the bottom of the lock
  screen plus a status-bar chip. Live Notifications came only from Samsung's own apps and a few
  partners. Media playback appears in the Now Bar for apps with an active `MediaSession`.
- **One UI 8** (Android 16) connects the Now Bar to Android 16 Live Updates. Press and Samsung's
  community describe a "Live notifications for all apps" developer option in the betas and third-party
  delivery and ride apps appearing after they adopted the Android 16 API. One UI 8.5 adds Clock alarms
  and timers and reportedly a per-app Live Notifications setting.
- **Position**: the Now Bar sits at the bottom of the lock screen, not at the camera. The status-bar
  chip sits next to the clock. Galaxy phones use a centred punch-hole.
- **How to reach it**: the standard Live Update. There is no public Samsung SDK.
- Confidence: low–medium. No Samsung developer page was found that states the eligibility rules.

### Xiaomi HyperOS: Focus notifications and HyperIsland (Super Island)

- **HyperOS 2**: Focus notifications in the status bar, shade, lock screen, AOD and foldable outer
  screens. **HyperOS 3**: Super Island, a pill around the punch-hole with summary and expanded states.
- **Private API**: a JSON string under the notification extra `miui.focus.param` (root `param_v2`:
  `ticker`, `param_island` with `bigIslandArea` / `smallIslandArea`, `baseInfo`, `hintInfo`, `timeout`
  default 720 min…), images under `miui.focus.pics`, actions under `miui.focus.actions`. Remote
  islands go through the Xiaomi push channel, with a payload of at most 3072 bytes.
- **Access**: "Apply for permission to send Focus Notifications by email"; `hasFocusPermission` checks
  it at run time; Xiaomi calls it "public beta". (Source: Alibaba Cloud EMAS integration docs, which
  link Xiaomi's template library.)
- **Behaviour**: the expanded state collapses after 5 s; newer notifications win; without an end, the
  island goes after 1 h and the card after 12 h. Intended for ride-hailing, delivery, queueing,
  charging, navigation; not for marketing.
- **HyperOS 3.1** (Android 16, rolling out globally from Europe) reportedly maps Android 16 Live Updates
  into HyperIsland, so standard apps reach it without the private API. HyperIsland shows up to three
  activities and also picks up media apps. Low confidence: press only.

### OPPO ColorOS and OnePlus OxygenOS: Fluid Cloud / Live Alerts

- Fluid Cloud is a pill that grows out of the punch-hole. OnePlus calls the same thing Live Alerts.
  ColorOS 15 advertised third-party support; ColorOS 17 syncs it across phones, tablets and watches.
- **Access**: OPPO Open Platform templates (progress, match, highlight, large graphic, symmetric),
  driven by server push after you "contact OPPO for confirmation" and get a Fluid Cloud client id and
  secret. Gated.
- Press expects ColorOS 16 and later to accept Android 16 Live Updates too. Not confirmed by OPPO
  docs found here.
- Confidence: low–medium (Alibaba EMAS docs pointing to OPPO's portal).

### vivo OriginOS: Origin Island (Atomic Island)

- A pill around the punch-hole, with five templates (emphasis, progress, symmetric, basic, navigation).
- **Access**: a private protocol of `notification.superx.*` extras, defined in vivo Open Platform docs.
  Apps not on vivo's list are dropped silently (error 2208 `NOTINLIST`); you apply by email.
  Community reports say OriginOS 6 doesn't map Android 16 Live Updates onto the island,
  `canPostPromotedNotifications()` returns false, and overseas builds turn the feature off.
- Confidence: low (open-source issue trackers quoting vivo's docs).

### Honor MagicOS: Magic Capsule

- A capsule around the punch-hole for timers, music, calls, screen casting, and partner services
  (12306 trains, Alipay ride-hailing, Feishu calls in MagicOS 10).
- **Access**: partner integrations. Community code reaches it through private
  `framework-magic` classes (`CapsuleData`, `NotificationEx.setHnFeature`) by reflection, which is not
  something to ship.
- Confidence: low (press and community code).

### Nothing, Motorola and near-stock skins

- **Nothing OS 4** (Android 16) mirrors Android 16 Live Updates onto the rear Glyph lights as "Glyph
  Progress", for any app that posts Live Updates. Release notes via press; low confidence.
- **Motorola** and other near-stock skins: no own island found. They should show the stock chip and
  card. No Motorola source found; assumption from AOSP.

### What this means

- **Live Updates is the open path** on Pixel, Samsung One UI 8+, Nothing, near-stock skins and
  (reportedly) Xiaomi HyperOS 3.1. One correctly built notification covers most devices sold outside
  China.
- **Private islands** (HyperOS Focus on older builds, Fluid Cloud, Origin Island, Magic Capsule) need an
  OEM agreement, a vendor push channel and a vendor JSON format each. They matter mostly in China. A
  framework can expose a hook for app-supplied vendor extras, but can't make them work without the
  app's own approval.
- **The app doesn't control position or size.** Every island is drawn by System UI around the cutout,
  from the app's text, icon and progress. The app supplies content, never geometry.

## Cutouts

### Measuring

Readings from the throwaway app (1080 px wide screens, density 2.625):

| Cutout              | `DisplayCutout.getBoundingRects()`           | `getCutoutPath()` bounds    | Safe insets       | `WindowInsets.getBoundingRects(displayCutout)` |
| ------------------- | -------------------------------------------- | --------------------------- | ----------------- | ---------------------------------------------- |
| Pixel 10 punch-hole | `[485,0][595,142]` (110×142)                 | `[497.5,44.5][581.5,128.5]` | top 142           | full-width band `0,0–1080,142`                 |
| Corner hole (left)  | `[0,0][136,136]`                             | `[40,39][128,127]`          | top 136           | full-width band                                |
| Wide double notch   | `[351,0][729,84]` and `[351,2316][729,2400]` | `[351,0][729,2400]`         | top 84, bottom 84 | two full-width bands                           |
| Tall notch          | `[414,0][666,126]` (252×126)                 | `[414,0][666,126]`          | top 126           | full-width band                                |
| Corner (right)      | `[954,0][1080,126]`                          | `[954,0][1080,126]`         | top 126           | full-width band                                |
| Waterfall           | none                                         | null                        | left 53, right 53 | two full-height side bands                     |
| None                | –                                            | –                           | 0                 | `[]`                                           |

Pixel 10 rounded corners report radius 132 px at each corner (`WindowInsets.getRoundedCorner`).

What to use:

- `WindowInsets.getDisplayCutout()` (API 28) → `DisplayCutout`. Its `getBoundingRects()` gives the
  real cutout rectangles. `getCutoutPath()` (API 31) gives the exact shape: on the Pixel 10 the hole is
  84 px across inside a 110 × 142 bounding rect.
- `getSafeInsetTop/Left/Right/Bottom` give the padding to keep content clear of it.
- `getWaterfallInsets()` (API 30) covers curved edges, which have no bounding rect.
- `WindowInsets.getRoundedCorner(position)` (API 31) gives the corner radius and centre.
- `WindowInsets.getBoundingRects(Type.displayCutout())` (API 35) returns the whole inset _band_, not
  the cutout shape. It's meant for caption bars; don't use it to find the hole.
- On the medium-phone AVD with emulated cutouts, the status-bar inset (63 px) was smaller than the
  cutout inset (136 px). Real devices size the status bar to cover the cutout; the emulator overlay
  doesn't. Read both and use the larger.

### Drawing your own pill

An app can draw a pill around the cutout inside its own window. Use `layoutInDisplayCutoutMode =
ALWAYS` (default edge-to-edge from Android 15) and the path above. That works only while the app is
in front, and it should stay decoration: the system chip lives in the same strip and the status bar
draws over the app.

A system-wide "fake island" needs a `TYPE_APPLICATION_OVERLAY` window with `SYSTEM_ALERT_WINDOW`.
That is a poor idea:

- The Android docs put application overlays "below critical system windows like the status bar", so
  an overlay can't sit on top of the status-bar strip where the camera is. It would float under it.
- The user has to grant the special "Display over other apps" access by hand. Play reviews overlay
  use, and an overlay that looks like system UI risks rejection under the deceptive-behaviour policy.
- It would fight the real chip or island on every skin that has one.

The system surfaces exist so the app doesn't draw the island: post a Live Update (Android) or a Live
Activity (iOS), and System UI places it around whatever cutout the device has.

## Media

| Platform / skin      | What a `MediaSession` + `MediaStyle` app gets automatically                                          | Source                       |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------- |
| iOS                  | Now Playing in the Dynamic Island, Lock Screen, Control Center, Watch (via `MPNowPlayingInfoCenter`) | Apple docs, common practice  |
| AOSP / Pixel 13+     | Media player in Quick Settings and at the top of the shade, lock-screen player; no status-bar chip   | Seen on a device             |
| Samsung One UI 7 / 8 | Now Bar media card on the lock screen, media in Quick Panel                                          | Press, Samsung support pages |
| Xiaomi HyperOS 3     | Music in HyperIsland                                                                                 | Press                        |
| OPPO / OnePlus       | Music in Fluid Cloud / Live Alerts                                                                   | Press                        |
| vivo, Honor          | Music in Origin Island and Magic Capsule (first-party and some partner players)                      | Press                        |

Media is not a Live Update: `MediaStyle` isn't on the promotable list, and on the emulator a playing
media notification got no chip. Media surfaces are driven by the `MediaSession` state (metadata,
playback state, actions), not by the notification's text. So "music in the island" is a media-session
feature on both platforms, separate from live activities.

## What flyck does today

`LiveActivity.start(name, { state, url })` in `packages/activity/src/liveActivity.ts`:

- **iOS** (`packages/activity/ios/HybridRouterActivity.swift`): `Activity.request` with
  `FlyckActivityAttributes { name }` and a content state of `{ json, url }`. No push type, no stale
  date, no relevance score, no alert. `end` dismisses immediately. The app's widget extension must
  decode the JSON and draw every presentation. chat-bench has no extension, so its `start` is refused
  (`packages/examples/chat-bench/FEATURES.md`).
- **Android** (`packages/activity/android/.../HybridRouterActivity.kt`): an ongoing notification on a
  default-importance "Live updates" channel with `title`, `text`, and `progress`. On API 36+ it uses
  `ProgressStyle` with `android.requestPromotedOngoing`, and the `setup` command adds
  `POST_PROMOTED_NOTIFICATIONS`. Below 36 it uses plain `setProgress`.

What the emulator showed for flyck's builder: it is promotable and gets a chip, but the chip shows
only the generic sync icon because nothing sets short text or a time.

Gaps:

1. **No chip text.** No `setShortCriticalText`, no `setWhen` / chronometer. Countdowns ("arrives in
   6 min", timers) can't reach the chip.
2. **No promotion feedback.** `start` doesn't report whether the notification was promoted
   (`canPostPromotedNotifications`, `FLAG_PROMOTED_ONGOING`) or offer to open the promotion setting.
3. **One generic small icon** (`stat_notify_sync` unless the app has a notification icon), which is
   all the chip shows when text doesn't fit.
4. **No media session.** Music can't reach the island or the media players on either platform.
5. **No remote updates on iOS** (push tokens, push-to-start, channels) and no `relevanceScore`,
   `staleDate`, alert or dismissal policy.
6. **Untyped presentations.** On iOS every presentation is hand-written Swift in the extension; on
   Android the JSON keys `title` / `text` / `progress` are an undocumented convention.
7. **No OEM hook**: no way to add vendor extras (`miui.focus.param` etc.) for apps that have the
   approval.

## Recommendation

### One activity definition, presentations as data

Define an activity once, in TypeScript, as the fields every surface can show: title, short text for
the chip / compact trailing, progress, an end time for countdowns, an icon. Each platform maps those
fields onto its own surfaces. iOS keeps the option of custom SwiftUI in the extension for apps that
want it. The app picks a presentation level, and the framework degrades it per device.

```ts
import { LiveActivity, MediaSession } from "@flyck/activity";

// Declared once; the widget scaffold generates the default SwiftUI views from it.
export const delivery = LiveActivity.define("delivery", {
  icon: "car", // SF Symbol on iOS, a notification drawable on Android
  presentation: "island", // "notification" | "island"
});

const run = await delivery.start({
  url: "/orders/42",
  state: {
    title: "Driver on the way",
    text: "Arriving soon",
    short: "6 min", // chip / compact trailing; keep it ≤ 5 characters
    progress: 0.3, // or { segments, points } on Android 16+
    endsAt: Date.now() + 6 * 60_000, // countdown in the chip and compact view
  },
  relevance: 50, // iOS relevanceScore
  staleAfter: 10 * 60_000,
});

run.surface; // "island" | "chip" | "lockScreen" | "notification": what the system granted
run.update({ short: "2 min", progress: 0.8 }, { alert: true });
run.end({ dismiss: "after", afterMs: 15 * 60_000 });

LiveActivity.canPromote(); // Android: canPostPromotedNotifications; iOS: areActivitiesEnabled
LiveActivity.openPromotionSettings();

// Music is a media session, not a live activity.
const player = MediaSession.create({ title: "Song", artist: "Artist", artwork, durationMs });
player.setPlaying(true, { positionMs: 42_000 });
player.onCommand("pause" | "play" | "next" | "previous" | "seek", handler);
```

How each presentation degrades:

| `presentation`   | iOS with island                                                  | iOS without island          | Android 16+ (Pixel, One UI 8, HyperOS 3.1, Nothing) | Android 15 and below / gated skins |
| ---------------- | ---------------------------------------------------------------- | --------------------------- | --------------------------------------------------- | ---------------------------------- |
| `"island"`       | Live Activity: compact / minimal / expanded + Lock Screen        | Lock Screen + alert banners | Promoted Live Update: chip + pinned card            | Ongoing notification with progress |
| `"notification"` | Local notification (a Live Activity can't opt out of the island) | Local notification          | Ongoing notification, no promotion request          | Ongoing notification               |
| `MediaSession`   | Now Playing (island, Lock Screen)                                | Now Playing (Lock Screen)   | Media player + OEM islands                          | Media player                       |

So "notification only" versus "notification plus island" is a real choice on Android (request
promotion or don't). On iOS it is a choice between a Live Activity (which always takes the island when
there is one) and an ordinary notification.

### What to build first

1. **Android chip content**: map `short` to `setShortCriticalText` and `endsAt` to `setWhen` plus a
   countdown chronometer, and let apps set the small icon. Small change, and on the emulator it was the
   difference between a bare icon and "6 min".
2. **Promotion status**: return what was granted (`FLAG_PROMOTED_ONGOING` after posting), add
   `canPromote()` and `openPromotionSettings()`, and a `presentation: "notification"` that skips the
   request.
3. **Typed state and generated SwiftUI**: make `title / text / short / progress / endsAt / icon` the
   documented state, and have the widget scaffold (in progress separately) generate default compact,
   minimal, expanded and Lock Screen views from it, read `isDynamicIslandLimitedInWidth`, and add
   `.supplementalActivityFamilies([.small])` for Watch and CarPlay.
4. **`MediaSession`**: `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter` on iOS, `MediaSession` +
   `MediaStyle` (Media3 if the module can take the dependency) on Android. This is what puts music in
   the island everywhere.
5. **iOS remote updates**: push tokens, push-to-start, channels, `relevanceScore`, `staleDate`, alerts.
6. **Later, an escape hatch for vendor extras**, so an app with Xiaomi, OPPO or vivo approval can
   attach its own payload. flyck shouldn't implement any private island format itself.

## Real-device testing

Remote device services that could confirm the OEM findings (none were used; each needs an account):

| Service                       | Devices                               | Needs                                                                                                          |
| ----------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Samsung Remote Test Lab       | Galaxy S24/S25/S26 on One UI 7–8.5    | Samsung account; free daily credits; interactive screen; install an APK                                        |
| Xiaomi cloud testing (Mi dev) | Xiaomi, Redmi, POCO on HyperOS        | Xiaomi developer account, mostly China-region devices                                                          |
| OPPO cloud testing            | OPPO, OnePlus, realme on ColorOS      | OPPO Open Platform account; developer verification                                                             |
| vivo cloud testing            | vivo, iQOO on OriginOS                | vivo developer account; China real-name verification for most devices                                          |
| Honor developer cloud         | Honor on MagicOS                      | Honor developer account                                                                                        |
| Firebase Test Lab             | Pixels and some Samsung, Xiaomi, OPPO | Google Cloud project with billing; scripted runs only (Robo/instrumentation), screenshots, no live interaction |

The useful test on each is the throwaway probe from this research: post a promoted `ProgressStyle`
notification with short text and a `MediaStyle` session, then screenshot the status bar, lock screen
and island. That would settle whether One UI 8, HyperOS 3.1 and ColorOS 16 put a plain Live Update in
their islands.

## Devices used in this research

- **Android**: AVDs `la-pixel10` (Pixel 10 profile, native punch-hole) and `la-cutouts` (medium phone,
  with the corner, double, hole, tall and waterfall cutout overlays), both on the API 37 Google Play
  image already installed. Both deleted afterwards. No system images were downloaded.
- **iOS**: simulators `la-island` (iPhone 17 Pro) and `la-notch` (iPhone 16e) on iOS 27.2. Both deleted
  afterwards.
- **Not captured**: Android lock screen and AOD placement (the emulator dozed after locking), the
  iPhone 16e Lock Screen (the simulator screen stays dark after locking), and flyck's own Android
  `LiveActivity` through chat-bench (the only local build is a debug build that wants a dev server). Its
  notification builder was reproduced line for line in the probe instead.

## Sources

- Android: [Live Updates](https://developer.android.com/develop/ui/views/notifications/live-update),
  [`Notification.ProgressStyle`](https://developer.android.com/reference/android/app/Notification.ProgressStyle),
  [Support display cutouts](https://developer.android.com/develop/ui/views/layout/display-cutout),
  [`DisplayCutout`](https://developer.android.com/reference/android/view/DisplayCutout),
  [`WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY`](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_APPLICATION_OVERLAY),
  [Media controls](https://developer.android.com/media/implement/surfaces/mobile).
- Apple: [Displaying live data with Live Activities](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities),
  [Starting and updating Live Activities with ActivityKit push notifications](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications),
  [Becoming a now playable app](https://developer.apple.com/documentation/mediaplayer/becoming-a-now-playable-app).
- Xiaomi: [Alibaba Cloud EMAS, Xiaomi Super Island push](https://help.aliyun.com/en/document_detail/3037956.html).
- OPPO: [Alibaba Cloud EMAS, OPPO Fluid Cloud preparations](https://help.aliyun.com/en/document_detail/2997310.md),
  which links the OPPO Open Platform template pages.
- Samsung (low confidence): [Android Authority on One UI 8 Live Updates](https://www.androidauthority.com/one-ui-8-live-updates-support-3573794/),
  [Samsung Members on Live Notifications in One UI 8](https://r2.community.samsung.com/t5/Galaxy-S/Android-16-s-Live-Notifications-Feature-on-One-UI-8/td-p/20774921),
  [Samsung Now bar support page](https://www.samsung.com/us/support/answer/ANS10004605/).
- Xiaomi HyperOS 3.1 (low confidence): [XimiTimes](https://ximitimes.com/xiaomi-hyperos-3-1-makes-hyperisland-smarter-all-new-features-revealed-86929/),
  [Gizmochina](https://www.gizmochina.com/2026/02/10/5-hyperos-3-features-that-make-it-better-than-stock-android/).
- vivo (low confidence): [clawbench issue on Origin Island](https://github.com/clawbench-dev/clawbench/issues/715),
  [OpenMinis issue](https://github.com/OpenMinis/OpenMinis/issues/238),
  [originos-toolkit notes](https://github.com/cameleonnbss/originos-toolkit/blob/main/docs/ORIGINISLAND.md).
- Honor (low confidence): [Huawei Central](https://www.huaweicentral.com/after-huawei-honor-phones-can-soon-get-train-details-on-magic-capsule/),
  [community MagicCapsule code](https://github.com/Oyama-Mahiro-onimai/MagicCapsule),
  [Massdex Magic Capsule](https://www.massdex.io/products/magic-capsule/).
- Nothing (low confidence): [9to5Google](https://9to5google.com/2025/12/02/nothing-phone-3a-and-phone-3a-pro-get-their-android-16-update/),
  [Engadget](https://www.engadget.com/mobile/smartphones/android-16-starts-rolling-out-to-nothing-phones-182637951.html).

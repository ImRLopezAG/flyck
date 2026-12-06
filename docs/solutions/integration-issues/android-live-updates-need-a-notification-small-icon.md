---
title: Android Live Updates fail without an app icon, and the launcher icon draws as a white square
date: 2026-12-06
category: integration-issues
module: flyck Android notifications (HybridRouterActivity, LocalNotifications, HybridBackgroundTasks) and `flyck setup`
problem_type: integration_issue
component: notifications
severity: medium
applies_when:
  - "An Android notification, Live Update or foreground-task notification fails to post, or posts with a blank or white-square icon"
  - "You are choosing what `setSmallIcon` gets"
tags: [android, notifications, live-updates, app-icon, small-icon]
---

# Android Live Updates need a notification small icon

## Context

Live Updates posted nothing on an example app with no `android:icon` in its manifest. `context.applicationInfo.icon` was 0. `Notification.Builder.setSmallIcon(0)` throws when the notification posts, so the Live Update was lost. A system-icon fallback fixed the crash.

The obvious next step, falling back to the launcher icon, doesn't work either. Android draws the status-bar icon from the alpha channel alone. A launcher icon is opaque, so it shows as a solid white square, and an adaptive launcher icon is worse.

## Guidance

- Never pass `applicationInfo.icon` to `setSmallIcon` as the main choice. The small icon is its own asset: a white glyph on transparency, about 24 dp, in `drawable-*`, not `mipmap-*`.
- flyck looks the icon up by name: `flyck_notification_icon`, which `flyck setup` writes from `notifications.icon` in app.json. Without it, flyck uses a system glyph (`stat_notify_sync`, `ic_dialog_info`), never the launcher icon. `notificationSmallIcon()` in `NotificationSmallIcon.kt` is the one place that decides, for notifications, Live Updates and background-task progress alike.
- Setup refuses a notification icon with no alpha channel, because it would draw as a square.
- Give every app a launcher icon as well. `flyck doctor` warns when one is missing, and the store needs one anyway.

## Why

The small icon and the launcher icon are drawn under different rules: the status bar is a monochrome mask, and the launcher shows the full image. One image can't satisfy both, so the fix is a second asset, not a better fallback.

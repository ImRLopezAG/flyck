package com.margelo.nitro.flyck_notifications

import com.margelo.nitro.flyck.*

import android.content.Context

/**
 * The status-bar icon for notifications, Live Updates and task progress. It is the
 * `flyck_notification_icon` drawable `flyck setup` writes from `notifications.icon`, a white
 * glyph on transparency. Without one it is [fallback], a system glyph: the launcher icon is
 * opaque and draws as a white square, and an app without `android:icon` reports 0, which the
 * system rejects.
 */
internal fun notificationSmallIcon(context: Context, fallback: Int): Int =
  context.resources.getIdentifier("flyck_notification_icon", "drawable", context.packageName).takeIf { it != 0 }
    ?: fallback

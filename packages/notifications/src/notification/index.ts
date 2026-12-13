// `@flyck/notifications/notification`: what a `*.notification.tsx` file imports. It stays free of
// native modules and of the router, so a notification file stands alone and a server can render
// its view for a push.
import { defined, primitive, type ImageNode } from "@flyck/activity/widget";

export {
  createNotification,
  renderNotificationView,
  type AnyNotification,
  type Notification,
  type NotificationContent,
  type NotificationOptions,
  type NotificationProps,
  type NotificationViewPayload,
  type ViewThemes,
} from "./createNotification";
export {
  Gauge,
  HStack,
  ProgressView,
  Spacer,
  Text,
  VStack,
  type DataInputOf,
  type DataOf,
  type DataValidator,
  type GaugeProps,
  type HStackProps,
  type SpacerProps,
  type StandardSchemaV1,
  type TextProps,
  type VStackProps,
  type WidgetColor as ViewColor,
} from "@flyck/activity/widget";

export interface ImageProps {
  /**
   * An `http(s)://`, `file://` or base64 `data:` URL, or an object with a `uri`. Undefined draws
   * nothing, which suits an optional avatar. `notificationImage` from `@flyck/notifications` turns
   * a bundled image into a `data:` URL. On iOS a `file://` URL must point into the App Group
   * container or the app bundle, which the content extension can read.
   */
  src: string | { uri: string } | undefined;
  /** Width and height, in points (iOS) and dp (Android). */
  size?: number;
  width?: number;
  /** With only a height, the image spans the view's width. */
  height?: number;
  /** Clipped to a circle, as an avatar. Otherwise the corners are slightly rounded. */
  round?: boolean;
  /** `fill` crops to the frame (the default); `fit` shows the whole image inside it. */
  fit?: "fill" | "fit";
}

/**
 * An image in a notification view, loaded by the native renderer when the notification shows:
 * off the main thread on Android, at most 5 MB, and left out when it fails to load.
 */
export const Image = primitive<ImageProps>("Image", (props) => {
  const src = typeof props.src === "string" ? props.src : props.src?.uri;
  if (src === undefined || src === "") return undefined;
  return defined<ImageNode>({
    type: "image",
    src,
    width: props.width ?? props.size,
    height: props.height ?? props.size,
    round: props.round,
    fit: props.fit,
  });
});

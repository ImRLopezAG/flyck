import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { latestRouter } from "flyck/kit";
import type { AnyFlyck } from "flyck";
import { SOURCE_PARAM, sourceMarker } from "flyck/kit";
import { nativeActivity } from "./native";
import { hrefOf, type RouteTarget } from "flyck/kit";
import { provideWidgetHost, themePalette } from "./widget/store";

provideWidgetHost(() => ({
  read: (key) => nativeActivity()?.getWidgetData(key),
  write: (key, json) => nativeActivity()?.setWidgetData(key, json),
  reload: (kind) => nativeActivity()?.reloadWidgets(kind),
  installedKinds: async () => (await nativeActivity()?.installedWidgetKinds()) ?? [],
  url: (target) => widgetUrl(target as RouteTarget<AnyRouter, string>),
  palette: themePalette,
}));

/**
 * Writes `data` as JSON under `key` in the storage the app shares with its widgets: the App
 * Group's `UserDefaults` on iOS, the `flyck.widgets` shared preferences on Android.
 */
export function setWidgetData(key: string, data: unknown): void {
  nativeActivity()?.setWidgetData(key, JSON.stringify(data));
}

/** Asks the system to refresh the app's widgets of `kind`, or all of them. */
export function reloadWidgets(kind?: string): void {
  nativeActivity()?.reloadWidgets(kind);
}

/**
 * The URL a widget tap opens, for the widget's `widgetURL` or `Link`. It reaches
 * `router.openUrl` with `source: 'widget'`. Built with the app's first linking prefix.
 */
export function widgetUrl<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = string>(
  target: RouteTarget<TRouter, TTo>,
): string {
  return markedUrl(hrefOf(target as RouteTarget<AnyRouter, string>), "widget");
}

/** `href` as a URL under the app's first linking prefix, marked with `source`. */
export function markedUrl(href: string, source: "widget" | "liveActivity", router = latestRouter()): string {
  const prefix = (router as AnyFlyck | undefined)?.linkingPrefixes[0];
  if (prefix === undefined) throw new Error("flyck: widget and Live Activity URLs need a linking scheme or domain.");
  const hash = href.indexOf("#");
  const path = hash === -1 ? href : href.slice(0, hash);
  const marked = `${path}${path.includes("?") ? "&" : "?"}${SOURCE_PARAM}=${encodeURIComponent(sourceMarker(source))}${hash === -1 ? "" : href.slice(hash)}`;
  return `${prefix.replace(/\/$/, "")}${marked}`;
}

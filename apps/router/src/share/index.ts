// links — begin
import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { hrefOf, type RouteTarget } from "../activity/target";
import { linkPolicy } from "../linking/routeLinking";
import { latestRouter, type AnyNitroRouter } from "../router/createRouter";
import type { NativeShareRequest, NativeShareResult } from "../specs/Share.nitro";
import { nativeShare } from "./native";

/** How the share sheet ended: whether the user picked a target, and which one. */
export type ShareResult = NativeShareResult;

/** An iOS activity the sheet can hide, or the raw identifier of another app's activity. */
export type ShareActivity =
  | "print"
  | "copyToPasteboard"
  | "assignToContact"
  | "saveToCameraRoll"
  | "addToReadingList"
  | "airDrop"
  | "openInIBooks"
  | "markupAsPDF"
  | "message"
  | "mail"
  | "postToFacebook"
  | "postToTwitter"
  | "postToWeibo"
  | "postToFlickr"
  | "postToVimeo"
  | "postToTencentWeibo"
  | (string & Record<never, never>);

interface ShareSheet {
  /** The sheet's title on Android, and the subject of mail-like targets. */
  title?: string;
  message?: string;
  /** iOS activities to hide, such as `print`. Android has no equivalent and ignores it. */
  excludedActivities?: ShareActivity[];
}

/** Shares a route's universal link; `to` and `params` are typed like a `Link`'s. */
export type ShareRouteOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & ShareSheet & { to: string; url?: never; files?: never };

/** Shares a URL, files, or both. `files` are absolute paths or `file://` URLs. */
export interface ShareUrlOptions extends ShareSheet {
  url?: string;
  files?: string[];
  to?: never;
}

function required() {
  const native = nativeShare();
  if (native === undefined) throw new Error("nitro-router: sharing needs nitro-router's native module.");
  return native;
}

/**
 * The route's universal link: the first `https` prefix the router answers plus the route's href.
 * A route that did not opt in with `linking: { universal: true }` has none, since its web link
 * would not open the app.
 */
function universalLink(target: RouteTarget<AnyRouter, string | undefined>): string {
  const router = latestRouter() as AnyNitroRouter | undefined;
  if (router === undefined) throw new Error("nitro-router: create the app's router before sharing a route.");
  const href = hrefOf(target, router);
  const chain = router.getMatchedRoutes(href.split(/[?#]/)[0]!)[0];
  if (!linkPolicy(chain).universal) {
    throw new Error(
      `nitro-router: share cannot give ${href} a universal link; set linking: { universal: true } on its route.`,
    );
  }
  const base = router.linkingPrefixes.find((prefix) => /^https:\/\//i.test(prefix));
  if (base === undefined) {
    throw new Error(`nitro-router: share needs an https domain; add one to the plugin's linking domains.`);
  }
  return `${base.replace(/\/+$/, "")}${href}`;
}

/**
 * Opens the system share sheet and resolves when it closes. `share({ to, params })` shares the
 * route's universal link; `share({ url, files })` shares a URL and files. `completed` is whether
 * the user picked a target, and `activity` names it. Android cannot report whether the target
 * then finished, so `completed` there means a target was picked.
 */
export function share<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
  options: ShareRouteOptions<TRouter, TTo>,
): Promise<ShareResult>;
export function share(options: ShareUrlOptions): Promise<ShareResult>;
export async function share(options: ShareRouteOptions<AnyRouter, string | undefined> | ShareUrlOptions) {
  const {
    title,
    message,
    excludedActivities = [],
    url,
    files = [],
    ...target
  } = options as ShareUrlOptions & RouteTarget<AnyRouter, string | undefined>;
  if (target.to !== undefined && url !== undefined)
    throw new Error("nitro-router: share takes a route or a url, not both.");
  for (const file of files) {
    if (!/^(\/|file:\/\/\/)/.test(file)) throw new Error(`nitro-router: share needs absolute file paths, not ${file}.`);
  }
  const link = target.to === undefined ? url : universalLink(target);
  if (link === undefined && message === undefined && files.length === 0) {
    throw new Error("nitro-router: Nothing to share; pass a route, a url, a message or files.");
  }
  const request: NativeShareRequest = {
    ...(title === undefined ? {} : { title }),
    ...(message === undefined ? {} : { message }),
    ...(link === undefined ? {} : { url: link }),
    files,
    excludedActivities,
  };
  return required().share(request);
}
// links — end

import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { AnyFlyck } from "flyck";
import { hrefOf, latestRouter, linkPolicy, type RouteTarget } from "flyck/kit";
import type { IncomingShare, NativeShareRequest, NativeShareResult, ShareAnchor } from "./specs/Share.nitro";
import { nativeShare } from "./native";

/** How the share sheet ended: whether the user picked a target, and which one. */
export type ShareResult = NativeShareResult;
export type { IncomingShare, ShareAnchor };

/** A view the iPad popover can point at: anything with its frame in the window, such as a `ViewRef`. */
export interface ShareAnchorView {
  getFrameInWindow(): ShareAnchor;
}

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
  /**
   * iPad: what the share popover points at, such as the button that opened it: a view ref, or a
   * rectangle in the window in points. Without one it sits at the screen's centre. Phones ignore it.
   */
  anchor?: ShareAnchorView | ShareAnchor | null;
}

/** The anchor's rectangle in the window, or undefined when there is none or it is not laid out. */
function anchorRect(anchor: ShareAnchorView | ShareAnchor | null | undefined): ShareAnchor | undefined {
  if (anchor === undefined || anchor === null) return undefined;
  const frame = "getFrameInWindow" in anchor ? anchor.getFrameInWindow() : anchor;
  if (![frame.x, frame.y, frame.width, frame.height].every(Number.isFinite)) return undefined;
  return { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
}

/** Shares a route's universal link; `to` and `params` are typed like a `Link`'s. */
export type ShareRouteOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & ShareSheet & { to: string; url?: never; files?: never };

/**
 * Shares a URL, files, or both. `files` are absolute paths, `file://` URLs, or paths relative to
 * the folder transfers use: the app's documents (iOS) or files (Android) folder. A relative path
 * may not leave that folder, through `..` or a symbolic link.
 */
export interface ShareUrlOptions extends ShareSheet {
  url?: string;
  files?: string[];
  to?: never;
}

/**
 * An absolute path or `file://` URL as given; a relative one normalized, and refused when it leaves
 * the app's folder. The native side resolves it and refuses a symbolic link that leads outside.
 */
function sharedFilePath(file: string): string {
  if (/^(\/|file:\/\/\/)/.test(file)) return file;
  const segments: string[] = [];
  let escapes = false;
  for (const segment of file.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.pop() === undefined) escapes = true;
  }
  if (escapes || segments.length === 0) {
    throw new Error(`flyck: share takes files inside the app's folder or absolute paths, not ${JSON.stringify(file)}.`);
  }
  return segments.join("/");
}

function required() {
  const native = nativeShare();
  if (native === undefined) throw new Error("flyck: sharing needs @flyck/share's native module. Run nitro-ui prepare.");
  return native;
}

/**
 * The route's universal link: the first `https` prefix the router answers plus the route's href.
 * A route that did not opt in with `linking: { universal: true }` has none, since its web link
 * would not open the app.
 */
function universalLink(target: RouteTarget<AnyRouter, string | undefined>): string {
  const router = latestRouter() as AnyFlyck | undefined;
  if (router === undefined) throw new Error("flyck: create the app's router before sharing a route.");
  const href = hrefOf(target, router);
  const chain = router.getMatchedRoutes(href.split(/[?#]/)[0]!)[0];
  if (!linkPolicy(chain).universal) {
    throw new Error(
      `flyck: share cannot give ${href} a universal link; set linking: { universal: true } on its route.`,
    );
  }
  const base = router.linkingPrefixes.find((prefix) => /^https:\/\//i.test(prefix));
  if (base === undefined) {
    throw new Error(`flyck: share needs an https domain; add one to the plugin's linking domains.`);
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
    anchor,
    url,
    files = [],
    ...target
  } = options as ShareUrlOptions & RouteTarget<AnyRouter, string | undefined>;
  if (target.to !== undefined && url !== undefined) throw new Error("flyck: share takes a route or a url, not both.");
  const paths = files.map(sharedFilePath);
  const link = target.to === undefined ? url : universalLink(target);
  if (link === undefined && message === undefined && paths.length === 0) {
    throw new Error("flyck: Nothing to share; pass a route, a url, a message or files.");
  }
  const rect = anchorRect(anchor);
  const request: NativeShareRequest = {
    ...(rect === undefined ? {} : { anchor: rect }),
    ...(title === undefined ? {} : { title }),
    ...(message === undefined ? {} : { message }),
    ...(link === undefined ? {} : { url: link }),
    files: paths,
    excludedActivities,
  };
  return required().share(request);
}

/**
 * The share another app sent to this one that has not been taken yet, returned once: its text,
 * subject and files copied into the app's cache. Android only for now; see FINDINGS.md.
 */
export function takeIncomingShare(): IncomingShare | undefined {
  return nativeShare()?.takeIncoming();
}

const incomingListeners = new Set<(share: IncomingShare) => void>();

/**
 * Calls `listener` each time another app shares to this one while it runs, after its files are
 * copied. A share that opened the app arrives before JavaScript listens: read it with
 * `takeIncomingShare()` when the app starts. Returns a function that stops.
 */
export function onIncomingShare(listener: (share: IncomingShare) => void): () => void {
  const native = nativeShare();
  if (native === undefined) return () => {};
  const own = (share: IncomingShare) => listener(share);
  incomingListeners.add(own);
  if (incomingListeners.size === 1) {
    native.setIncomingListener((share) => {
      // Taken here, so a later `takeIncomingShare()` does not return it again.
      native.takeIncoming();
      for (const receive of Array.from(incomingListeners)) {
        try {
          receive(share);
        } catch (error) {
          console.error("flyck: incoming share listener failed.", error);
        }
      }
    });
  }
  return () => {
    if (!incomingListeners.delete(own)) return;
    if (incomingListeners.size === 0) native.setIncomingListener(undefined);
  };
}

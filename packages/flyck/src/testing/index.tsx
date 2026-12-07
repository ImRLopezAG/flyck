// Device tests render without the app entry, so they register the built-in features themselves.
import "../extensions/in-tree";
import type { AnyRoute } from "@tanstack/router-core";
import { render, waitFor } from "nitro-ui-harness";
import { diffOutlets, shownOutlet, snapshotOf, type SnapshotDiff } from "../devtools/model";
import { Root } from "../entry/Root";
import type { SlotDefinition } from "../slots/slotRouter";
import { slots as generatedSlots } from "virtual:flyck/slots";
import { NativeProbeContext, type NativeProbe } from "../native/OutletStack";
import type { NativeState } from "../native/reconciler";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import type { OpenUrlOptions, RouterLinkingOptions } from "../linking/linking";
// notifications-routing — begin
import { incomingUrlSource, pluginPrefixes, setIncomingUrlSource } from "../linking/linking";
import { extensionRegistry } from "../extensions/registry";
// notifications-routing — end
import { reportAppState, type AppState } from "../state/appState";
// offline — begin
import { reportNetwork, type NetworkState } from "../state/network";
// offline — end
import {
  setNavigationStateStore,
  type NavigationStateStore,
  type RestoreStateOptions,
  type SavedNavigationState,
} from "../restore/snapshot";

export interface RenderRouterOptions {
  routeTree: AnyRoute;
  /**
   * Where the app starts; the target's outlet gets its root entry beneath it. A relaunch by
   * `killAndRestore` takes it as the router's initial route.
   */
  initialUrl?: string;
  context?: Record<string, unknown>;
  /** The router's `navigationFixes`, for apps that apply the nitro-ui-navigation patch. */
  navigationFixes?: boolean;
  /** The router's `linking`, such as the `prefixes` `openUrl` accepts. */
  linking?: RouterLinkingOptions;
  /** The router's `restoreState`; `killAndRestore` hands its saved state to the relaunched app. */
  restoreState?: RestoreStateOptions;
  /**
   * The slots whose routers the app root attaches, as `appSlots` gives them for the app's route
   * tree. Without it, `router.slots` stays empty.
   */
  slots?: readonly SlotDefinition[];
}

export interface RenderedRouter {
  router: AnyFlyck;
  /** Throws a readable diff unless router location, outlet stacks and native stacks agree. */
  expectInSync(): void;
  /** Waits until router and native agree, then returns. */
  settle(options?: { timeout?: number }): Promise<void>;
  /** The navigation container's native state, as the navigators last reported it. */
  nativeState(): NativeState | undefined;
  /** Sends an action to the navigation container, as a native gesture would. */
  dispatchNative(action: object): void;
  /** The system back action: pops the focused stack, or dismisses a sheet or modal. */
  nativeBack(): Promise<void>;
  /** A swipe-back; a cancelled swipe never reaches JavaScript, so nothing changes. */
  swipeBack(options?: { cancel?: boolean }): Promise<void>;
  /** Swipes the top sheet or modal down. */
  dismissSheet(): Promise<void>;
  /** Taps a tab in the tab bar. `tab` is the tab route's id. */
  switchTab(tab: string): Promise<void>;
  /** Hands a URL to `router.openUrl`, as an incoming deep link would, and waits until router and native agree. */
  openUrl(url: string, options?: OpenUrlOptions): Promise<boolean>;
  /**
   * Moves the router's window to `state`, as the native lifecycle callbacks would. Going from
   * `active` to `background` passes through `inactive`, as on a device, and back again.
   */
  setAppState(state: AppState): void;
  // offline — begin
  /** Reports the network as the native monitor would: `useNetwork`, Query's online state and offline routes follow. */
  setNetwork(state: Partial<NetworkState>): void;
  // offline — end
  /**
   * Closes the app and launches it again, and returns the relaunched app. After a close by the
   * operating system (`by: 'os'`, the default) the router gets the navigation state it saved,
   * as `restoreState` restores it on a device; after a user's swipe-kill it starts fresh.
   */
  killAndRestore(options?: { by?: "os" | "user" }): Promise<RenderedRouter>;
}

/** The native snapshot store as the system treats it across a close, kept between relaunches. */
function systemStore() {
  const saved = new Map<string, string>();
  let restored = new Map<string, SavedNavigationState>();
  const store: NavigationStateStore = {
    save: (windowId, snapshot) => void saved.set(windowId, snapshot),
    takeRestored: (windowId) => {
      const taken = restored.get(windowId);
      restored.delete(windowId);
      return taken;
    },
  };
  const close = (byOs: boolean) => {
    const savedAt = Date.now();
    restored = new Map(byOs ? [...saved].map(([windowId, snapshot]) => [windowId, { snapshot, savedAt }]) : []);
    saved.clear();
  };
  return { store, close };
}

/** Tasks `settle` waits after agreement, for screen effects and their re-renders to commit. */
const SETTLE_ROUNDS = 3;

const APP_STATE_ORDER: readonly AppState[] = ["active", "inactive", "background"];

/** The key of the tab navigator that has `tab`, so a tab tap reaches it rather than the root stack. */
function tabNavigatorKey(state: NativeState | undefined, tab: string): string | undefined {
  if (state === undefined) return undefined;
  if (state.routes.some((route) => route.name === tab)) return state.key;
  for (const route of state.routes) {
    const key = tabNavigatorKey(route.state, tab);
    if (key !== undefined) return key;
  }
  return undefined;
}

function describeDiff(diff: SnapshotDiff, location: string): string {
  const lines = [`router location ${location}; focus router ${diff.focus.router}, native ${diff.focus.native ?? "—"}`];
  for (const outlet of diff.outlets) {
    lines.push(
      `  ${outlet.id} ${outlet.status}: router [${outlet.router.join(", ")}] native [${outlet.native?.join(", ") ?? "unmounted"}]`,
    );
  }
  return lines.join("\n");
}

/**
 * Mounts flyck's app root with a route tree on the device and waits until the native
 * navigators show it. Native drivers send the actions the native navigators report for the
 * matching gesture, so the reconciler sees them as user-initiated.
 */
export function renderRouter(options: RenderRouterOptions): Promise<RenderedRouter> {
  return launch(options, systemStore(), true);
}

async function launch(
  options: RenderRouterOptions,
  system: ReturnType<typeof systemStore>,
  firstLaunch: boolean,
  // notifications-routing — begin
  launchTap?: string,
  // notifications-routing — end
): Promise<RenderedRouter> {
  if (options.restoreState !== undefined) setNavigationStateStore(system.store);
  const probe: NativeProbe = {};
  let router: AnyFlyck | undefined;
  const getRouter = () =>
    // notifications-routing — begin
    withLaunchTap(
      launchTap,
      () =>
        // notifications-routing — end
        (router = createRouter({
          routeTree: options.routeTree,
          context: options.context,
          navigationFixes: options.navigationFixes,
          linking: options.linking,
          restoreState: options.restoreState,
          // A relaunch starts at `initialUrl` as its initial route, beneath any restored screens.
          ...(firstLaunch || options.initialUrl === undefined ? {} : { initialHref: options.initialUrl }),
        } as never) as AnyFlyck),
    );
  await render(
    <NativeProbeContext.Provider value={probe}>
      <Root getRouter={getRouter} slots={options.slots} />
    </NativeProbeContext.Provider>,
  );
  await waitFor(() => {
    if (probe.state === undefined || router === undefined) throw new Error("The navigators did not mount.");
  });
  const mounted = router!;

  const diff = () => diffOutlets(snapshotOf("test", mounted.outlets, mounted.nativeLayout, probe.state));
  const expectInSync = () => {
    const result = diff();
    const snapshot = mounted.outlets.snapshot();
    const outlet = snapshot.outlets[shownOutlet(mounted.nativeLayout, snapshot.outlets, snapshot.focused)] ?? [];
    const top = outlet.at(-1)?.href;
    const location = mounted.state.location.href;
    const hostOnTop = top === undefined || outlet.at(-1)?.host === true;
    if (!result.inSync || (!hostOnTop && top !== location)) {
      throw new Error(`Router and native disagree:\n${describeDiff(result, location)}`);
    }
  };
  const settle = async ({ timeout = 3000 } = {}) => {
    await waitFor(expectInSync, { timeout });
    // Agreement can come before React has run the new screens' effects and the renders they
    // cause, such as a usePreventRemove registering. React runs one round per task, so wait out
    // a few before the test acts, then check again.
    for (let round = 0; round < SETTLE_ROUNDS; round++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await waitFor(expectInSync, { timeout });
  };
  const send = async (action: object) => {
    const before = probe.state;
    probe.container?.dispatch(action);
    // The navigator reports the change on a later tick; wait for it before checking agreement.
    await waitFor(() => {
      if (probe.state === before) throw new Error(`Native did not report ${JSON.stringify(action)}.`);
    });
    await settle();
  };

  await mounted.launched;
  // notifications-routing — begin
  if (launchTap !== undefined) await settle();
  // notifications-routing — end
  if (firstLaunch && launchTap === undefined && options.initialUrl !== undefined) {
    await mounted.navigate({ to: options.initialUrl } as never);
    await settle();
  }

  return {
    router: mounted,
    nativeState: () => probe.state,
    dispatchNative: (action) => probe.container?.dispatch(action),
    expectInSync,
    settle,
    nativeBack: () => send({ type: "GO_BACK" }),
    swipeBack: (swipe) => (swipe?.cancel === true ? settle() : send({ type: "GO_BACK" })),
    dismissSheet: () => send({ type: "GO_BACK" }),
    switchTab: (tab) => send({ type: "JUMP_TO", payload: { name: tab }, target: tabNavigatorKey(probe.state, tab) }),
    setAppState: (state) => {
      const from = APP_STATE_ORDER.indexOf(mounted.appState);
      const to = APP_STATE_ORDER.indexOf(state);
      const step = to > from ? 1 : -1;
      for (let index = from; index !== to;) {
        index += step;
        reportAppState(mounted.windowId, APP_STATE_ORDER[index]!);
      }
    },
    // offline — begin
    setNetwork: (state) => {
      const connected = state.isConnected ?? true;
      reportNetwork({
        isConnected: connected,
        type: state.type ?? (connected ? "wifi" : "none"),
        isExpensive: state.isExpensive ?? false,
      });
    },
    // offline — end
    killAndRestore: async ({ by = "os" } = {}) => {
      mounted.disconnect();
      system.close(by === "os");
      return launch(options, system, false);
    },
    openUrl: async (url, openOptions) => {
      const opened = await mounted.openUrl(url, openOptions);
      await settle();
      return opened;
    },
  };
}

// links — begin
/**
 * Opens `url` as an incoming deep link would: it reaches `router.openUrl` with `source:
 * 'deepLink'`, goes through the linking prefixes and each route's `linking`, and the call waits
 * until router and native agree. Resolves to whether the app opened it.
 */
export function simulateDeepLink(app: RenderedRouter, url: string): Promise<boolean> {
  return app.openUrl(url, { source: "deepLink" });
}
// links — end

// notifications-routing — begin
/** Creates the router with a native launch URL that a notification tap supplied, as a cold start would. */
function withLaunchTap<T>(url: string | undefined, create: () => T): T {
  if (url === undefined) return create();
  const previous = incomingUrlSource();
  const prefixes = pluginPrefixes();
  let launchUrl: { url: string; source: string } | undefined = { url, source: "notification" };
  setIncomingUrlSource(
    {
      takeInitialUrl: () => {
        const taken = launchUrl;
        launchUrl = undefined;
        return taken;
      },
      subscribe: () => () => {},
    },
    prefixes,
  );
  try {
    return create();
  } finally {
    setIncomingUrlSource(previous, prefixes);
  }
}

/** An action button or reply on the tapped notification. */
export interface SimulatedNotificationAction {
  /** The action's id. */
  action: string;
  /** The reply text, for an action with `textInput`. */
  text?: string;
  data?: Record<string, unknown>;
  notificationId?: string;
}

/**
 * Taps a notification whose payload `url` is `url`, as the native side delivers it: it reaches
 * `router.openUrl` with `source: 'notification'`, so the linking prefixes, rewrites, middleware
 * and stack building apply, and the call waits until router and native agree. With `action`, the
 * user chose an action button or sent a reply instead, which goes to the target route's
 * `notification.onAction` only when the URL passes the same linking policy as a tap and the
 * target's middleware lets the user in; otherwise the action is dropped. Resolves to whether the
 * tap opened the URL.
 *
 * Given render options instead of a rendered app, the tap launches the app (a cold start): the
 * URL is the native launch URL, the first screen is its target or wherever middleware sends it,
 * and the launched app is returned.
 */
export function simulateNotificationTap(
  app: RenderedRouter,
  url: string,
  action?: SimulatedNotificationAction,
): Promise<boolean>;
export function simulateNotificationTap(options: RenderRouterOptions, url: string): Promise<RenderedRouter>;
export async function simulateNotificationTap(
  target: RenderedRouter | RenderRouterOptions,
  url: string,
  action?: SimulatedNotificationAction,
): Promise<boolean | RenderedRouter> {
  if (!("router" in target)) return launch(target, systemStore(), true, url);
  if (action === undefined) return target.openUrl(url, { source: "notification" });
  await extensionRegistry.service<(router: unknown, event: unknown) => Promise<void>>("notificationAction")?.(
    target.router,
    {
      notificationId: action.notificationId ?? "simulated",
      actionId: action.action,
      ...(action.text === undefined ? {} : { text: action.text }),
      url,
      data: action.data ?? {},
    },
  );
  return false;
}
// notifications-routing — end
// biometric — begin
export { mockBiometrics } from "../auth/mockBiometrics";
export type { MockBiometrics, MockBiometricsOptions } from "../auth/mockBiometrics";
// biometric — end
// screen-security — begin
export { mockScreenSecurity } from "../screen/mockScreenSecurity";
export type { MockScreenSecurity } from "../screen/mockScreenSecurity";
// screen-security — end

/** The app's generated slots, for `renderRouter({ routeTree, slots: appSlots })` with the app's own route tree. */
export const appSlots: readonly SlotDefinition[] = generatedSlots;
export type { SlotDefinition };

export { withTheme } from "./theme";
export type { WithThemeOptions } from "./theme";

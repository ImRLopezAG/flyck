import { createNetwork } from "./network";
import { createDatabaseInspector } from "./database";
import { deviceFeed } from "./deviceFeed";
// telemetry-adapters — begin
import { observeTelemetry } from "./telemetry";
import { observeInstrumentation } from "flyck/kit";
// telemetry-adapters — end
import type { OutletTree } from "flyck/kit";
import type { NativeLayout, NativeState } from "flyck/kit";
import type { AnyFlyck } from "flyck";
import { runCommand, type Relaunch } from "./commands";
import { snapshotOf } from "./model";
// auth — begin
import { inspectorContributions } from "./contributions";
// auth — end
// accessibility — begin
import { auditIssues, subscribeAudit } from "flyck/kit";
// accessibility — end
// styling — begin
import { styledView, styledViewHandles, styledViews, watchStyles } from "./styles";
// styling — end
// tap-inspection — begin
import { loadHybrid, type ViewInspector } from "flyck/kit";
import { createTapInspection, type TapInspectorHost } from "./tapInspection";
// tap-inspection — end
import type { AppMessage, DevtoolsCommand } from "./protocol";
import { parseCommand } from "./protocol";
import { recordTimeline } from "./timeline";
import { overlayVisible, subscribeOverlay } from "./overlayState";
import { openBusSocket, type BusSocket } from "./socket";
// perf — begin
import { installFetchProfiler, observePerf, sampleRuntimeMetrics } from "flyck/kit";
import { createPerfBuffer, PERF_BATCH_MS, PERF_MAX_BATCH, PERF_MEMORY_INTERVAL_MS } from "./perf";
// perf — end

/** Defined by the bundler: true in development, false in release builds, which drop this client. */
declare const __DEV__: boolean;

/**
 * Defined by @flyck/devtools/plugin as its devtools server's port; undefined
 * otherwise, so an app without the panel never opens a socket.
 */
declare const __FLYCK_DEVTOOLS_PORT__: number | undefined;

/** Defined by @flyck/devtools/plugin as this dev-server run's session token. */
declare const __FLYCK_DEVTOOLS_TOKEN__: string | undefined;

export { DEFAULT_DEVTOOLS_PORT } from "./port";

export interface DevtoolsClientOptions {
  /** Names this window in the panel. */
  windowId: string;
  tree: OutletTree;
  layout: NativeLayout;
  /**
   * The window's router. With it the panel's Timeline lists its navigations, and the panel's
   * commands run on it.
   */
  router?: AnyFlyck;
  /** Reloads the runtime for the panel's relaunch commands; without it they only warn. */
  relaunch?: Relaunch;
  /** The bus URL. Defaults to the plugin's server on 127.0.0.1, which an Android emulator reaches through `adb reverse`. */
  url?: string;
}

export interface DevtoolsClient {
  /** Publishes the container's latest state; call it from the container's state change. */
  reportNative(state: NativeState | undefined): void;
  dispose(): void;
}

const inactive: DevtoolsClient = { reportNative() {}, dispose() {} };

/** Streams a window's outlet tree and native state to the devtools panel during development. */
export function connectDevtools(options: DevtoolsClientOptions): DevtoolsClient {
  // A runtime without the flag (tests, other bundlers) is not development.
  if (typeof __DEV__ === "undefined" || !__DEV__) return inactive;
  const port = typeof __FLYCK_DEVTOOLS_PORT__ === "number" ? __FLYCK_DEVTOOLS_PORT__ : undefined;
  if (options.url === undefined && port === undefined) return inactive;
  const { windowId, tree, layout } = options;
  const feed = options.router && !windowId.includes(" @") ? deviceFeed(options.router) : undefined;
  const token = typeof __FLYCK_DEVTOOLS_TOKEN__ === "string" ? __FLYCK_DEVTOOLS_TOKEN__ : "";
  const url = options.url ?? `ws://127.0.0.1:${port}/__flyck/bus?role=app&token=${encodeURIComponent(token)}`;
  let actual: NativeState | undefined;
  let socket: BusSocket | undefined;
  let disposed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  let session: number | undefined;
  let network: ReturnType<typeof createNetwork> | undefined;
  let database: ReturnType<typeof createDatabaseInspector> | undefined;
  function stopInspectors() {
    network?.dispose();
    database?.dispose();
    network = undefined;
    database = undefined;
  }

  const current = () => {
    // auth — begin
    const contribution = inspectorContributions();
    const snapshot = {
      ...snapshotOf(windowId, tree, layout, actual),
      ...contribution.state,
      panels: contribution.panels,
      overlay: overlayVisible(),
      // tap-inspection — begin
      tapInspection: tapInspection.state(),
      // tap-inspection — end
    };
    // auth — end
    // accessibility — begin
    snapshot.a11y = auditIssues();
    // accessibility — end
    // styling — begin
    snapshot.styles = styledViews();
    // styling — end
    const router = options.router;
    if (router === undefined) return snapshot;
    const matches = router.state.matches.map((match) => ({
      routeId: match.routeId,
      pathname: match.pathname,
      status: match.status,
      params: match.params as Record<string, string>,
      loaded: match.loaderData !== undefined,
    }));
    return { ...snapshot, location: router.state.location.href, matches };
  };

  function send(message: AppMessage) {
    feed?.publish(message);
    if (socket?.open !== true) return;
    if (message.type === "snapshot" && network && database) {
      // Browser-only results stay out of the on-device feed.
      socket.send(
        JSON.stringify({
          ...message,
          session,
          snapshot: {
            ...message.snapshot,
            network: network.state(),
            database: database.state(),
          },
        }),
      );
    } else socket.send(JSON.stringify(message));
  }

  // A single navigation can change the tree, native state and timeline together. Read the
  // latest values once after the burst. A continuous stream must never postpone the flush.
  let pending: ReturnType<typeof setTimeout> | undefined;
  let stylesOnly = false;
  function cancelPending() {
    clearTimeout(pending);
    pending = undefined;
  }
  function flush() {
    cancelPending();
    if (socket?.open === true || (feed && overlayVisible())) send({ type: "snapshot", snapshot: current() });
  }
  function schedule(styles: boolean) {
    if ((socket?.open !== true && !(feed && overlayVisible())) || (pending !== undefined && (styles || !stylesOnly)))
      return;
    cancelPending();
    stylesOnly = styles;
    pending = setTimeout(flush, styles ? 100 : 16);
  }
  function publish() {
    schedule(false);
  }

  // tap-inspection — begin
  const tapInspection = createTapInspection({
    host: () => loadHybrid<ViewInspector>("ViewInspector") as TapInspectorHost | undefined,
    handles: styledViewHandles,
    snapshot: styledView,
    onChange: publish,
  });
  // tap-inspection — end

  // perf — begin
  // Samples wait in a bounded backlog while the bus is unreachable and go out in batches once it is.
  const perfBacklog = createPerfBuffer();
  let perfTimer: ReturnType<typeof setTimeout> | undefined;
  function flushPerf() {
    clearTimeout(perfTimer);
    perfTimer = undefined;
    if (socket?.open !== true) return;
    let dropped = perfBacklog.takeDropped();
    while (perfBacklog.size > 0) {
      send({ type: "perf", windowId, samples: perfBacklog.take(PERF_MAX_BATCH), dropped });
      dropped = 0;
    }
  }
  // perf — end

  /** Runs a command the server forwarded from the panel; malformed ones are dropped. */
  function receive(text: string) {
    const router = options.router;
    if (router === undefined || disposed || !socket?.open) return;
    let command: DevtoolsCommand | undefined;
    try {
      const message = JSON.parse(text);
      if (message?.type === "catalog") {
        if (message.catalog && typeof message.catalog === "object") feed?.catalog(message.catalog);
        return;
      }
      if (message?.type === "panels" && feed && typeof message.connected === "boolean") {
        if (message.connected) {
          session = message.session;
          network ??= createNetwork(publish);
          database ??= createDatabaseInspector(publish);
        } else {
          stopInspectors();
          tapInspection.stop();
        }
        flush();
        return;
      }
      if (message?.type !== "command" || message.windowId !== windowId) return;
      command = parseCommand(message.command);
    } catch {
      return;
    }
    if (command?.type === "network") return void network?.run(command);
    if (command?.type === "database") return void database?.run(command);
    if (command !== undefined) void runCommand(router, command, options.relaunch, tapInspection);
  }

  function connect() {
    const next = openBusSocket(url, {
      onOpen: () => {
        flush();
        // perf — begin
        flushPerf();
        // perf — end
      },
      onMessage: receive,
      onClose: () => {
        if (!disposed && socket === next) {
          stopInspectors();
          cancelPending();
          // tap-inspection — begin
          // Without a panel nobody would see the pick, and the app would keep losing taps.
          tapInspection.stop();
          // tap-inspection — end
          // perf — begin
          clearTimeout(perfTimer);
          perfTimer = undefined;
          // perf — end
          retry = setTimeout(connect, 2000);
        }
      },
    });
    socket = next;
  }

  connect();
  const stop = tree.subscribe(publish);
  const stopOverlay = subscribeOverlay(publish);
  // telemetry-adapters — begin
  const stopTelemetry = observeTelemetry((event) => send({ type: "telemetry", windowId, event }));
  const stopInstrumentation = observeInstrumentation((event) => {
    if (event.type === "auth") publish();
    if (event.type === "exposure" || event.type === "purchase")
      send({ type: "instrumentation", windowId, event, at: Date.now() });
  });
  // telemetry-adapters — end
  // perf — begin
  const stopPerf = observePerf((sample) => {
    perfBacklog.push(sample);
    if (socket?.open === true) perfTimer ??= setTimeout(flushPerf, PERF_BATCH_MS);
  });
  const releaseFetch = installFetchProfiler();
  sampleRuntimeMetrics();
  const memoryTimer = setInterval(() => sampleRuntimeMetrics(undefined, false), PERF_MEMORY_INTERVAL_MS);
  // perf — end
  // accessibility — begin
  const stopAudit = subscribeAudit(publish);
  // accessibility — end
  // styling — begin
  // Styled views report on every render; one snapshot carries a burst of them.
  const stopStyles = watchStyles(() => schedule(true));
  // styling — end
  const stopTimeline =
    options.router === undefined
      ? undefined
      : recordTimeline(options.router, (event) => {
          send({ type: "event", windowId, event });
          // Matches change with loads that do not touch the outlet tree.
          publish();
        });
  return {
    reportNative(state) {
      actual = state;
      publish();
    },
    dispose() {
      disposed = true;
      stopInspectors();
      feed?.clear();
      clearTimeout(retry);
      cancelPending();
      stop();
      stopOverlay();
      // telemetry-adapters — begin
      stopTelemetry();
      stopInstrumentation();
      // telemetry-adapters — end
      // accessibility — begin
      stopAudit();
      // accessibility — end
      // styling — begin
      stopStyles();
      // styling — end
      // tap-inspection — begin
      tapInspection.dispose();
      // tap-inspection — end
      stopTimeline?.();
      // perf — begin
      clearTimeout(perfTimer);
      clearInterval(memoryTimer);
      stopPerf();
      releaseFetch();
      perfBacklog.clear();
      // perf — end
      socket?.close();
    },
  };
}

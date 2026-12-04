import type { OutletTree } from "../history/outletHistory";
import { visibleNativeKeys, type NativeLayout, type NativeState } from "../native/reconciler";
import type { DevtoolsSnapshot } from "./model";

/** Defined by the bundler: true in development, false in release builds, which drop this client. */
declare const __DEV__: boolean;

/** The port the plugin's devtools server listens on unless configured otherwise. */
export const DEFAULT_DEVTOOLS_PORT = 8790;

export interface DevtoolsClientOptions {
  /** Names this window in the panel. */
  windowId: string;
  tree: OutletTree;
  layout: NativeLayout;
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
  if (!__DEV__) return inactive;
  const { windowId, tree, layout } = options;
  const url = options.url ?? `ws://127.0.0.1:${DEFAULT_DEVTOOLS_PORT}/__nitro-router/bus?role=app`;
  let actual: NativeState | undefined;
  let socket: WebSocket | undefined;
  let disposed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function current(): DevtoolsSnapshot {
    const snapshot = tree.snapshot();
    const outlets: DevtoolsSnapshot["outlets"] = {};
    const expected: DevtoolsSnapshot["expected"] = {};
    for (const [id, entries] of Object.entries(snapshot.outlets)) {
      outlets[id] = entries.map(({ nativeKey, href, status }) => ({ nativeKey, href, status }));
      expected[id] = visibleNativeKeys(entries);
    }
    return { windowId, layout, focused: snapshot.focused, outlets, expected, actual };
  }

  function publish() {
    if (socket?.readyState !== 1) return;
    socket.send(JSON.stringify({ type: "snapshot", snapshot: current() }));
  }

  function connect() {
    const next = new WebSocket(url);
    socket = next;
    next.onopen = publish;
    next.onerror = () => {};
    next.onclose = () => {
      if (!disposed && socket === next) retry = setTimeout(connect, 2000);
    };
  }

  connect();
  const stop = tree.subscribe(publish);
  return {
    reportNative(state) {
      actual = state;
      publish();
    },
    dispose() {
      disposed = true;
      clearTimeout(retry);
      stop();
      socket?.close();
    },
  };
}

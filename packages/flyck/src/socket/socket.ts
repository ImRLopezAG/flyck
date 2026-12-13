import { WebSocket } from "nitro-networking";
import { appStateOf, primaryWindow, subscribePrimaryAppState, type AppState } from "../state/appState";
import { networkState, subscribeNetwork } from "../state/network";

/**
 * Where the socket is:
 * - `connecting`: opening a connection.
 * - `open`: connected; `send` works.
 * - `waiting`: the connection dropped and a new one starts after a delay, or when the network returns.
 * - `paused`: the connection dropped while the app was in the background; it reconnects in the foreground.
 * - `closed`: `close()` was called. A closed socket stays closed.
 */
export type SocketState = "connecting" | "open" | "waiting" | "paused" | "closed";

/** A text or binary message. */
export type SocketData = string | ArrayBuffer;

/** The events `Socket.on` listens for, with each listener's arguments. */
export interface SocketEvents {
  open: () => void;
  message: (data: SocketData) => void;
  /** The connection closed without `close()`; the socket reconnects. */
  close: () => void;
  /** The connection failed. A `close` event follows. */
  error: (error: Error) => void;
  state: (state: SocketState, previous: SocketState) => void;
}

/** Options for `createSocket`. */
export interface SocketOptions {
  /**
   * Where foreground and background changes come from. Defaults to the app's first window, which
   * needs flyck/entry. Pass `(listener) => subscribeAppState(windowId, listener)` from `flyck/kit`
   * to follow one window instead.
   */
  subscribeAppState?: (listener: (state: AppState) => void) => () => void;
}

/** A reconnecting WebSocket, from `createSocket`. */
export interface Socket {
  readonly url: string;
  readonly state: SocketState;
  /**
   * Sends one message once the socket is open. Rejects when it is not, since a message sent into a
   * dropped connection would be lost; the app decides whether to retry after the next `open`.
   */
  send(data: SocketData): Promise<void>;
  /** Closes the connection for good and removes every listener. Safe to call more than once. */
  close(): void;
  /** Listens for an event. Returns a function that stops listening. */
  on<E extends keyof SocketEvents>(event: E, listener: SocketEvents[E]): () => void;
}

/** The first delay before reconnecting, in milliseconds; it doubles on each failure. */
const SOCKET_INITIAL_DELAY = 1_000;
/** The longest delay before reconnecting, in milliseconds. */
export const SOCKET_MAX_DELAY = 30_000;

/** The delay before reconnect attempt `attempt` (0-based): doubling, capped, with up to half of it random. */
export function reconnectDelay(attempt: number, random = Math.random()): number {
  const capped = Math.min(SOCKET_MAX_DELAY, SOCKET_INITIAL_DELAY * 2 ** attempt);
  return Math.round(capped * (0.5 + random / 2));
}

/**
 * A WebSocket that reconnects. After a drop it tries again with a growing delay (1 s, doubling to
 * 30 s); it reconnects at once when the app returns to the foreground or the network comes back,
 * and stops trying while the app is in the background. Messages are not queued: `send` rejects
 * until the socket is open again.
 *
 * Built on nitro-networking's `WebSocket`, which Nitro UI always links. Nitro UI has no global
 * `WebSocket`. The connection opens immediately; an invalid URL throws.
 */
export function createSocket(url: string, options: SocketOptions = {}): Socket {
  type Native = InstanceType<typeof WebSocket>;
  const listeners: { [E in keyof SocketEvents]: Set<SocketEvents[E]> } = {
    open: new Set(),
    message: new Set(),
    close: new Set(),
    error: new Set(),
    state: new Set(),
  };
  let state: SocketState = "connecting";
  /** The live native socket and the listeners this socket added to it. */
  let connection: { socket: Native; subscriptions: { remove(): void }[] } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  // The default source reports only changes, so start from the first window's state when there is one.
  const firstWindow = options.subscribeAppState === undefined ? primaryWindow() : undefined;
  let appState: AppState = firstWindow === undefined ? "active" : appStateOf(firstWindow);

  function emit<E extends keyof SocketEvents>(event: E, ...args: Parameters<SocketEvents[E]>) {
    for (const listener of Array.from(listeners[event])) {
      try {
        (listener as (...values: Parameters<SocketEvents[E]>) => void)(...args);
      } catch (error) {
        console.error(`flyck: a socket "${event}" listener threw.`, error);
      }
    }
  }

  /** Read through a call: a listener run by `setState` can close the socket, which narrowing can't see. */
  const isClosed = () => state === "closed";

  function setState(next: SocketState) {
    if (next === state) return;
    const previous = state;
    state = next;
    emit("state", next, previous);
  }

  function release() {
    for (const subscription of connection?.subscriptions ?? []) subscription.remove();
    connection = undefined;
  }

  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function connect() {
    cancelTimer();
    setState("connecting");
    // A "state" listener may have closed the socket.
    if (isClosed()) return;
    const socket = new WebSocket(url);
    const current = () => connection?.socket === socket;
    connection = { socket, subscriptions: [] };
    const subscriptions = [
      socket.addOnOpenedListener(() => {
        if (!current()) return;
        attempt = 0;
        setState("open");
        emit("open");
      }),
      socket.addOnMessageReceivedListener((data) => {
        if (current()) emit("message", data);
      }),
      socket.addOnErrorListener((error) => {
        if (current()) emit("error", error);
      }),
      socket.addOnClosedListener(() => {
        if (!current()) return;
        release();
        emit("close");
        retry();
      }),
    ];
    // A socket that failed at once may already have closed and been released while its listeners were added.
    if (current()) connection!.subscriptions = subscriptions;
    else for (const subscription of subscriptions) subscription.remove();
  }

  /** After a drop: pause in the background, wait for the network when offline, else wait the backoff. */
  function retry() {
    if (state === "closed") return;
    cancelTimer();
    if (appState === "background") {
      setState("paused");
    } else {
      setState("waiting");
      if (state === "waiting" && networkState().isConnected) timer = setTimeout(connect, reconnectDelay(attempt++));
    }
  }

  /** Reconnects now, with the backoff reset, if the socket is waiting for its next try. */
  function reconnectNow() {
    if (state !== "waiting" && state !== "paused") return;
    if (!networkState().isConnected) {
      setState("waiting");
      return;
    }
    attempt = 0;
    connect();
  }

  const stopAppState = (options.subscribeAppState ?? subscribePrimaryAppState)((next) => {
    appState = next;
    if (next === "active") reconnectNow();
    else if (next === "background" && state === "waiting") {
      cancelTimer();
      setState("paused");
    }
  });
  const stopNetwork = subscribeNetwork((next, previous) => {
    if (!next.isConnected) cancelTimer();
    else if (!previous.isConnected && state === "waiting") reconnectNow();
  });

  try {
    connect();
  } catch (error) {
    stopAppState();
    stopNetwork();
    cancelTimer();
    release();
    throw error;
  }

  return {
    url,
    get state() {
      return state;
    },
    send(data) {
      if (state !== "open" || connection === undefined)
        return Promise.reject(new Error(`flyck: the socket to ${url} is ${state}, not open.`));
      return connection.socket.send(data);
    },
    close() {
      if (state === "closed") return;
      cancelTimer();
      stopAppState();
      stopNetwork();
      const socket = connection?.socket;
      release();
      try {
        socket?.close();
      } finally {
        setState("closed");
        for (const set of Object.values(listeners)) set.clear();
      }
    },
    on(event, listener) {
      if (state === "closed") return () => {};
      listeners[event].add(listener);
      return () => void listeners[event].delete(listener);
    },
  };
}

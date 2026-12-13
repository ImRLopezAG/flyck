import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { forgetWindow, reportAppState, resetAppStates, setConnectingWindow } from "../state/appState";
import { reportNetwork, resetNetwork } from "../state/network";

type Listener<T extends unknown[]> = (...args: T) => void;

class FakeSocket {
  static created: FakeSocket[] = [];
  readonly sent: unknown[] = [];
  closed = false;
  private readonly opened = new Set<Listener<[]>>();
  private readonly messages = new Set<Listener<[string | ArrayBuffer]>>();
  private readonly closes = new Set<Listener<[]>>();
  private readonly errors = new Set<Listener<[Error]>>();
  constructor(readonly url: string) {
    if (!/^wss?:\/\//.test(url)) throw new TypeError(`Invalid URL: ${url}`);
    FakeSocket.created.push(this);
  }
  private add<T extends unknown[]>(set: Set<Listener<T>>, listener: Listener<T>) {
    set.add(listener);
    return { remove: () => void set.delete(listener) };
  }
  addOnOpenedListener = (listener: Listener<[]>) => this.add(this.opened, listener);
  addOnMessageReceivedListener = (listener: Listener<[string | ArrayBuffer]>) => this.add(this.messages, listener);
  /** When set, the socket is already closed: a close listener is called as soon as it is added, as nitro-networking does. */
  closedBeforeListening = false;
  addOnClosedListener = (listener: Listener<[]>) => {
    const subscription = this.add(this.closes, listener);
    if (this.closedBeforeListening) listener();
    return subscription;
  };
  addOnErrorListener = (listener: Listener<[Error]>) => this.add(this.errors, listener);
  send(data: unknown) {
    this.sent.push(data);
    return Promise.resolve();
  }
  close() {
    this.closed = true;
  }
  // Driven by the tests, as the native socket would.
  open() {
    for (const listener of Array.from(this.opened)) listener();
  }
  receive(data: string) {
    for (const listener of Array.from(this.messages)) listener(data);
  }
  drop(error?: Error) {
    if (error) for (const listener of Array.from(this.errors)) listener(error);
    for (const listener of Array.from(this.closes)) listener();
  }
  get listenerCount() {
    return this.opened.size + this.messages.size + this.closes.size + this.errors.size;
  }
}

vi.mock("nitro-networking", () => ({ WebSocket: FakeSocket }));

const { createSocket, reconnectDelay, SOCKET_MAX_DELAY } = await import("./socket");
const { useSocket } = await import("./useSocket");

const last = () => FakeSocket.created.at(-1)!;
const URL = "wss://example.test/live";

beforeEach(() => {
  vi.useFakeTimers();
  // The largest jitter, so delays are exactly the doubling sequence.
  vi.spyOn(Math, "random").mockReturnValue(1);
  FakeSocket.created = [];
  resetAppStates();
  resetNetwork();
  setConnectingWindow("main");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createSocket", () => {
  it("opens, receives messages and sends while open", async () => {
    const socket = createSocket(URL);
    const received: unknown[] = [];
    socket.on("message", (data) => received.push(data));
    expect(socket.state).toBe("connecting");
    last().open();
    expect(socket.state).toBe("open");
    last().receive("hi");
    expect(received).toEqual(["hi"]);
    await socket.send("ping");
    expect(last().sent).toEqual(["ping"]);
  });

  it("rejects a send while not open, naming the state", async () => {
    const socket = createSocket(URL);
    await expect(socket.send("ping")).rejects.toThrow(/is connecting, not open/);
    expect(last().sent).toEqual([]);
  });

  it("unsubscribes when native construction fails", () => {
    const stop = vi.fn();
    expect(() => createSocket("bad", { subscribeAppState: () => stop })).toThrow();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("cancels a scheduled retry on network loss and stays offline across foregrounding", () => {
    const socket = createSocket(URL);
    last().drop();
    reportNetwork({ isConnected: false, type: "none", isExpensive: false });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    reportAppState("main", "background");
    reportAppState("main", "active");
    expect(socket.state).toBe("waiting");
    expect(FakeSocket.created).toHaveLength(1);
    reportNetwork({ isConnected: true, type: "wifi", isExpensive: false });
    expect(FakeSocket.created).toHaveLength(2);
  });

  it("resumes when an active window replaces the background primary", () => {
    const socket = createSocket(URL);
    setConnectingWindow("second");
    reportAppState("main", "background");
    last().drop();
    forgetWindow("main");
    expect(socket.state).toBe("connecting");
    expect(FakeSocket.created).toHaveLength(2);
  });

  it("throws for an invalid URL", () => {
    expect(() => createSocket("http://nope")).toThrow(/Invalid URL/);
  });

  it("reconnects after a drop with a doubling delay, capped", () => {
    const socket = createSocket(URL);
    last().open();
    last().drop();
    expect(socket.state).toBe("waiting");
    vi.advanceTimersByTime(999);
    expect(FakeSocket.created).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.created).toHaveLength(2);
    expect(socket.state).toBe("connecting");
    // Fails again before opening: the next delay doubles.
    last().drop();
    vi.advanceTimersByTime(1_999);
    expect(FakeSocket.created).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.created).toHaveLength(3);
    expect(reconnectDelay(10, 1)).toBe(SOCKET_MAX_DELAY);
    expect(reconnectDelay(0, 0)).toBe(500);
  });

  it("resets the delay once a connection opens", () => {
    createSocket(URL);
    last().drop();
    vi.advanceTimersByTime(1_000);
    last().drop();
    vi.advanceTimersByTime(2_000);
    last().open();
    last().drop();
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.created).toHaveLength(4);
  });

  it("reconnects at once when the app returns to the foreground", () => {
    const socket = createSocket(URL);
    last().drop();
    vi.advanceTimersByTime(1_000);
    last().drop();
    expect(socket.state).toBe("waiting");
    reportAppState("main", "inactive");
    reportAppState("main", "active");
    expect(FakeSocket.created).toHaveLength(3);
    expect(socket.state).toBe("connecting");
  });

  it("stops retrying in the background and resumes in the foreground", () => {
    const socket = createSocket(URL);
    last().drop();
    reportAppState("main", "background");
    expect(socket.state).toBe("paused");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    reportAppState("main", "active");
    expect(FakeSocket.created).toHaveLength(2);
  });

  it("pauses instead of waiting when it drops while the app is in the background", () => {
    const socket = createSocket(URL);
    last().open();
    reportAppState("main", "background");
    expect(socket.state).toBe("open");
    last().drop();
    expect(socket.state).toBe("paused");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
  });

  it("waits for the network while offline, and reconnects when it returns", () => {
    reportNetwork({ isConnected: false, type: "none", isExpensive: false });
    const socket = createSocket(URL);
    last().drop();
    expect(socket.state).toBe("waiting");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    reportNetwork({ isConnected: true, type: "wifi", isExpensive: false });
    expect(FakeSocket.created).toHaveLength(2);
  });

  it("reconnects at once when the network returns during a backoff", () => {
    createSocket(URL);
    last().drop();
    vi.advanceTimersByTime(1_000);
    last().drop();
    reportNetwork({ isConnected: false, type: "none", isExpensive: false });
    reportNetwork({ isConnected: true, type: "cellular", isExpensive: true });
    expect(FakeSocket.created).toHaveLength(3);
  });

  it("retries a connection that closed while its listeners were added, and keeps none of them", () => {
    const socket = createSocket(URL);
    last().drop();
    // The next native socket reports its close the moment a close listener is added.
    vi.spyOn(FakeSocket.created, "push").mockImplementationOnce(function (this: FakeSocket[], created: FakeSocket) {
      created.closedBeforeListening = true;
      return Array.prototype.push.call(this, created);
    });
    vi.advanceTimersByTime(1_000);
    const immediate = last();
    expect(immediate.closedBeforeListening).toBe(true);
    expect(immediate.listenerCount).toBe(0);
    expect(socket.state).toBe("waiting");
    vi.advanceTimersByTime(2_000);
    expect(FakeSocket.created).toHaveLength(3);
    socket.close();
  });

  it("stays closed when a state listener closes it while waiting or connecting", () => {
    for (const closeOn of ["waiting", "connecting"] as const) {
      FakeSocket.created = [];
      const socket = createSocket(URL);
      last().open();
      socket.on("state", (state) => {
        if (state === closeOn) socket.close();
      });
      last().drop();
      vi.advanceTimersByTime(60_000);
      reportAppState("main", "background");
      reportAppState("main", "active");
      expect(socket.state).toBe("closed");
      expect(FakeSocket.created).toHaveLength(1);
    }
  });

  it("stays closed after close() while open or connecting, even when the native close fires at once", () => {
    for (const opened of [true, false]) {
      FakeSocket.created = [];
      const socket = createSocket(URL);
      const native = last();
      native.close = () => {
        native.closed = true;
        native.drop();
      };
      if (opened) native.open();
      socket.close();
      expect(native.closed).toBe(true);
      expect(native.listenerCount).toBe(0);
      vi.advanceTimersByTime(60_000);
      reportNetwork({ isConnected: false, type: "none", isExpensive: false });
      reportNetwork({ isConnected: true, type: "wifi", isExpensive: false });
      expect(FakeSocket.created).toHaveLength(1);
      expect(socket.state).toBe("closed");
    }
  });

  it("starts paused when created while the app is in the background", () => {
    reportAppState("main", "background");
    const socket = createSocket(URL);
    last().drop();
    expect(socket.state).toBe("paused");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.created).toHaveLength(1);
    reportAppState("main", "active");
    expect(FakeSocket.created).toHaveLength(2);
  });

  it("keeps calling listeners after one throws", () => {
    const socket = createSocket(URL);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const received: unknown[] = [];
    socket.on("message", () => {
      throw new Error("listener bug");
    });
    socket.on("message", (data) => received.push(data));
    last().open();
    last().receive("still here");
    expect(received).toEqual(["still here"]);
    expect(errors).toHaveBeenCalledTimes(1);
  });

  it("reports errors before the close", () => {
    const socket = createSocket(URL);
    const events: string[] = [];
    socket.on("error", (error) => events.push(`error ${error.message}`));
    socket.on("close", () => events.push("close"));
    last().drop(new Error("refused"));
    expect(events).toEqual(["error refused", "close"]);
  });

  it("stays closed after close(): no reconnect from timers, foreground or network", () => {
    const socket = createSocket(URL);
    const states: string[] = [];
    socket.on("state", (state) => states.push(state));
    const native = last();
    native.drop();
    socket.close();
    expect(native.listenerCount).toBe(0);
    expect(socket.state).toBe("closed");
    vi.advanceTimersByTime(60_000);
    reportAppState("main", "background");
    reportAppState("main", "active");
    reportNetwork({ isConnected: false, type: "none", isExpensive: false });
    reportNetwork({ isConnected: true, type: "wifi", isExpensive: false });
    expect(FakeSocket.created).toHaveLength(1);
    expect(states).toEqual(["waiting", "closed"]);
    socket.close();
  });

  it("closes the native socket when closed while open", () => {
    const socket = createSocket(URL);
    last().open();
    socket.close();
    expect(last().closed).toBe(true);
  });

  it("follows the app state source it is given", () => {
    const listeners = new Set<(state: "active" | "inactive" | "background") => void>();
    const socket = createSocket(URL, {
      subscribeAppState: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    });
    last().drop();
    for (const listener of listeners) listener("background");
    expect(socket.state).toBe("paused");
    for (const listener of listeners) listener("active");
    expect(FakeSocket.created).toHaveLength(2);
    socket.close();
    expect(listeners.size).toBe(0);
  });
});

describe("useSocket", () => {
  function Probe(props: { url: string | null; onResult: (result: ReturnType<typeof useSocket>) => void }) {
    props.onResult(useSocket(props.url));
    return null;
  }

  it("tracks state, messages and errors, and sends while open", () => {
    let result!: ReturnType<typeof useSocket>;
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(createElement(Probe, { url: URL, onResult: (next) => (result = next) }));
    });
    const native = last();
    act(() => native.open());
    expect(result.state).toBe("open");
    act(() => native.receive("hello"));
    expect(result.lastMessage).toBe("hello");
    let sent!: Promise<void>;
    act(() => {
      sent = result.send("ping");
    });
    return sent.then(() => {
      expect(native.sent).toEqual(["ping"]);
      act(() => native.drop(new Error("refused")));
      expect(result.lastError?.message).toBe("refused");
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      act(() => last().open());
      expect(result.lastError).toBeUndefined();
      act(() => renderer.unmount());
    });
  });

  it("closes the socket on unmount", () => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(createElement(Probe, { url: URL, onResult: () => {} }));
    });
    const native = last();
    act(() => renderer.unmount());
    expect(native.closed).toBe(true);
  });

  it("opens a new socket when the URL changes, and none for null", async () => {
    let result!: ReturnType<typeof useSocket>;
    let renderer!: ReturnType<typeof create>;
    const onResult = (next: ReturnType<typeof useSocket>) => (result = next);
    act(() => {
      renderer = create(createElement(Probe, { url: URL, onResult }));
    });
    const first = last();
    act(() => renderer.update(createElement(Probe, { url: "wss://example.test/other", onResult })));
    expect(first.closed).toBe(true);
    expect(last().url).toBe("wss://example.test/other");
    const second = last();
    act(() => renderer.update(createElement(Probe, { url: null, onResult })));
    expect(second.closed).toBe(true);
    expect(result.state).toBe("closed");
    await expect(result.send("x")).rejects.toThrow(/no open socket/);
    act(() => renderer.unmount());
  });
});

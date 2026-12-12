import { useCallback, useEffect, useRef, useState } from "react";
import { createSocket, type Socket, type SocketData, type SocketOptions, type SocketState } from "./socket";

/** What `useSocket` returns. */
export interface UseSocketResult {
  state: SocketState;
  /** Sends one message; rejects while the socket is not open. */
  send: (data: SocketData) => Promise<void>;
  /** The latest message received, or undefined before the first one. */
  lastMessage: SocketData | undefined;
  /** The latest connection error, cleared when the socket opens again. */
  lastError: Error | undefined;
}

interface Snapshot {
  state: SocketState;
  lastMessage: SocketData | undefined;
  lastError: Error | undefined;
}

/**
 * A reconnecting socket for as long as the component is mounted (see `createSocket`). A new `url`
 * closes the old socket and opens one to the new address; `null` keeps no socket open. `options`
 * are read when the socket opens.
 */
export function useSocket(url: string | null, options?: SocketOptions): UseSocketResult {
  const [snapshot, setSnapshot] = useState<Snapshot>(() => ({
    state: url === null ? "closed" : "connecting",
    lastMessage: undefined,
    lastError: undefined,
  }));
  const socketRef = useRef<Socket | undefined>(undefined);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    // A fresh snapshot only when it differs, so mounting does not render twice.
    const reset = (state: SocketState) =>
      setSnapshot((previous) =>
        previous.state === state && previous.lastMessage === undefined && previous.lastError === undefined
          ? previous
          : { state, lastMessage: undefined, lastError: undefined },
      );
    if (url === null) {
      reset("closed");
      return;
    }
    const socket = createSocket(url, optionsRef.current);
    socketRef.current = socket;
    reset(socket.state);
    const update = (change: Partial<Snapshot>) => setSnapshot((previous) => ({ ...previous, ...change }));
    const stops = [
      socket.on("state", (state) => update(state === "open" ? { state, lastError: undefined } : { state })),
      socket.on("message", (lastMessage) => update({ lastMessage })),
      socket.on("error", (lastError) => update({ lastError })),
    ];
    return () => {
      for (const stop of stops) stop();
      socket.close();
      if (socketRef.current === socket) socketRef.current = undefined;
    };
  }, [url]);

  const send = useCallback((data: SocketData) => {
    const socket = socketRef.current;
    if (socket === undefined) return Promise.reject(new Error("flyck: useSocket has no open socket."));
    return socket.send(data);
  }, []);

  return { ...snapshot, send };
}

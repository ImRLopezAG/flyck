import { WebSocket } from "nitro-networking";

export interface BusSocket {
  readonly open: boolean;
  send(data: string): void;
  close(): void;
}

/**
 * Opens a socket with Nitro UI's networking module; Nitro UI's runtime has no global
 * `WebSocket`. `onClose` also runs when the connection fails.
 */
export function openBusSocket(
  url: string,
  handlers: { onOpen(): void; onClose(): void; onMessage?(text: string): void },
): BusSocket {
  const socket = new WebSocket(url);
  let open = false;
  let closed = false;
  const subscriptions = [
    socket.addOnOpenedListener(() => {
      open = true;
      handlers.onOpen();
    }),
    socket.addOnClosedListener(() => finish()),
    socket.addOnErrorListener(() => finish()),
    socket.addOnMessageReceivedListener((data) => {
      if (typeof data === "string") handlers.onMessage?.(data);
    }),
  ];
  function finish() {
    if (closed) return;
    closed = true;
    open = false;
    for (const subscription of subscriptions) subscription.remove();
    handlers.onClose();
  }
  return {
    get open() {
      return open;
    },
    send(data) {
      void socket.send(data).catch(() => finish());
    },
    close() {
      closed = true;
      open = false;
      for (const subscription of subscriptions) subscription.remove();
      socket.close();
    },
  };
}

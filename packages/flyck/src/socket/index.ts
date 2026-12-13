/**
 * A WebSocket that reconnects when the connection drops, when the app returns to the foreground
 * and when the network comes back.
 *
 * ```tsx
 * import { useSocket } from "flyck/socket";
 *
 * const { state, send, lastMessage } = useSocket("wss://example.com/live");
 * ```
 *
 * For the network itself, see `useNetwork` from `flyck/state`.
 */
export { createSocket } from "./socket";
export type { Socket, SocketData, SocketEvents, SocketOptions, SocketState } from "./socket";
export { useSocket } from "./useSocket";
export type { UseSocketResult } from "./useSocket";

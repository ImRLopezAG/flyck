import { OFFLINE_SCOPE } from "nitro-router/state";

/** The mutation key of every todo change sent to the server. */
export const CHANGE = ["todos", "change"] as const;

/**
 * Every change goes through nitro-router's durable queue, online or not: a send the server
 * fails is retried with backoff, waits behind earlier changes, and is kept across an app kill.
 */
export const changeQueue = { scope: { id: OFFLINE_SCOPE } };

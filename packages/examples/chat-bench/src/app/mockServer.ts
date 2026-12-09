// The messaging server, simulated on the phone: the app has no backend. A send takes a moment,
// a repeated idempotency key is accepted once, and a message starting with "/fail" is refused
// with a 422, which the outbox treats as permanent (no retries), to show the failed state.

/** A refusal the server will not change its mind about. Its 4xx `status` stops the retries. */
export class RefusedError extends Error {
  readonly status = 422;
  constructor() {
    super("The server refused this message.");
    this.name = "RefusedError";
  }
}

export interface Delivery {
  id: string;
  chatId: string;
  text: string;
}

const accepted = new Set<string>();
/** How long a send takes, in milliseconds. Tests shorten it. */
export const latency = { ms: 350 };

/** Delivers a message, or throws. A replay of a key already accepted succeeds without a copy. */
export async function deliver(message: Delivery, idempotencyKey: string): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, latency.ms));
  if (accepted.has(idempotencyKey)) return;
  if (message.text.trimStart().startsWith("/fail")) throw new RefusedError();
  accepted.add(idempotencyKey);
}

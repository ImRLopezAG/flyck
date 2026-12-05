import { useSyncExternalStore } from "react";
import { MutationObserver, QueryClient, type Mutation } from "@tanstack/query-core";
import { MMKV } from "nitro-mmkv";
import { setMutationStorage } from "nitro-router/state";
import { toast } from "nitro-router/ui";
import { postMessage, type Message } from "./api";
import { createAccountOutbox, ownerOf, type Owned } from "./accountOutbox";
import { auth } from "./auth";
import { errorText } from "./logic";

/**
 * The outbox: messages sent offline wait in MMKV, survive the app being killed, and go out in
 * order once the network returns. nitro-router pauses and persists the Query mutations; this
 * file only says where they are kept and how one is sent.
 */
export const queryClient = new QueryClient();

// Each account's messages are stored apart and only the signed-in account's are shown or sent;
// see accountOutbox.ts. Signing out keeps an account's messages until it signs in again.
const accounts = createAccountOutbox(new MMKV({ id: "chat.outbox" }), queryClient);
setMutationStorage(accounts.storage);

const accountOf = (user: unknown) => {
  const id = (user as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
};
auth.subscribe((state) => {
  if (state.status !== "loading") accounts.setAccount(accountOf(state.user));
});
void auth.ready.then(() => {
  const state = auth.state();
  if (state.status !== "loading") accounts.setAccount(accountOf(state.user));
});

export interface OutgoingMessage extends Owned {
  chatId: string;
  text: string;
  /** The idempotency key, chosen when the message is written so a replay keeps it. */
  key: string;
}

const SEND = ["send-message"] as const;

/** Messages that reached the server since launch, so the open chat can reload. */
const delivered = new Set<(message: Message) => void>();

queryClient.setMutationDefaults(SEND, {
  // `postMessage` refuses unless `owner` is still the signed-in account when the token is read.
  mutationFn: (variables: OutgoingMessage) =>
    postMessage(variables.chatId, variables.text, variables.key, variables.owner),
  onSuccess: (message: Message, _variables, _result, context) => {
    // Only messages that waited in the outbox carry this id; an online send needs no toast.
    if (context.meta?.offlineMutationId !== undefined) {
      toast.success({ title: "Sent from the outbox", description: message.text, position: "bottom" });
    }
    for (const listener of delivered) listener(message);
  },
  onError: (error) => {
    toast.error({ title: "Message not sent", description: errorText(error, "Try again later.") });
  },
});

let counter = 0;
const newKey = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2)}`;

/** Sends `text` to `chatId` now, or queues it in the outbox while offline. */
export function sendMessage(chatId: string, text: string) {
  const owner = accounts.account();
  if (owner === null) return;
  const observer = new MutationObserver<Message, Error, OutgoingMessage>(queryClient, { mutationKey: SEND });
  // A paused (offline) send settles later; failures are reported by the defaults' onError.
  observer.mutate({ owner, chatId, text, key: newKey() }).catch(() => {});
}

/** Calls `listener` with each message the server stores. Returns a function that stops. */
export function onDelivered(listener: (message: Message) => void) {
  delivered.add(listener);
  return () => void delivered.delete(listener);
}

// oxlint-disable-next-line no-explicit-any -- every mutation in the cache, whatever its types
const mine = (mutation: Mutation<any, any, any, any>) =>
  mutation.options.mutationKey?.[0] === SEND[0] &&
  accounts.account() !== null &&
  ownerOf(mutation.state.variables) === accounts.account();

// oxlint-disable-next-line no-explicit-any -- every mutation in the cache, whatever its types
const waiting = (mutation: Mutation<any, any, any, any>, chatId: string) =>
  mine(mutation) &&
  mutation.state.status === "pending" &&
  (mutation.state.variables as OutgoingMessage | undefined)?.chatId === chatId;

/** The texts of messages for `chatId` still in the outbox, oldest first. */
export function useOutbox(chatId: string): string[] {
  const read = () =>
    JSON.stringify(
      queryClient
        .getMutationCache()
        .getAll()
        .filter((mutation) => waiting(mutation, chatId))
        .sort((a, b) => a.state.submittedAt - b.state.submittedAt)
        .map((mutation) => (mutation.state.variables as OutgoingMessage).text),
    );
  const text = useSyncExternalStore((change) => queryClient.getMutationCache().subscribe(change), read, read);
  return JSON.parse(text) as string[];
}

/** How many of the signed-in account's messages wait in the outbox, and how many failed. */
export function useOutboxCounts(): { pending: number; failed: number } {
  const read = () => {
    const own = queryClient.getMutationCache().getAll().filter(mine);
    return `${own.filter((m) => m.state.status === "pending").length}/${own.filter((m) => m.state.status === "error").length}`;
  };
  const text = useSyncExternalStore((change) => queryClient.getMutationCache().subscribe(change), read, read);
  const [pending, failed] = text.split("/").map(Number);
  return { pending: pending ?? 0, failed: failed ?? 0 };
}

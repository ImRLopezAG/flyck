import { API_URL } from "./config";
import { auth } from "./auth";

export interface Chat {
  id: string;
  title: string;
  last?: Message;
}

export interface Message {
  id: string;
  chatId: string;
  from: string;
  text: string;
  sentAt: number;
}

interface RequestOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
}

async function request<T>(path: string, init: RequestOptions = {}, owner?: string): Promise<T> {
  const token = await auth.getToken();
  if (token === null) throw new Error("Signed out.");
  // A queued message goes out only with the token of the account that wrote it.
  if (owner !== undefined && (auth.state().user as { id?: unknown } | null)?.id !== owner) {
    throw new Error("This message belongs to another account.");
  }
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  if (!response.ok) throw new Error(`The chat server answered ${response.status}.`);
  return (await response.json()) as T;
}

export const fetchChats = () => request<Chat[]>("/api/chats");

export const fetchMessages = (chatId: string) =>
  request<Message[]>(`/api/chats/${encodeURIComponent(chatId)}/messages`);

/** Sends a message. `key` lets the server drop a repeat when the outbox replays one already stored. */
export const postMessage = (chatId: string, text: string, key: string, owner: string) =>
  request<Message>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: "POST",
      headers: { "idempotency-key": key },
      body: JSON.stringify({ text }),
    },
    owner,
  );

import { API_URL } from "./config";
import type { Todo } from "./logic";

/** The two lists the server keeps: the REST list, and the one that syncs through the outbox. */
export type ListName = "todos" | "shopping";

async function request(path: string, init: { method?: string; body?: unknown; key?: string } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "content-type": "application/json",
      // The offline mutation id: a server that sees the same key again has already stored the change.
      ...(init.key === undefined ? {} : { "idempotency-key": init.key }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  // The status tells the queue whether retrying can help: a 4xx refusal fails at once.
  if (!response.ok)
    throw Object.assign(new Error(`The server answered ${response.status}.`), {
      status: response.status,
    });
  return response;
}

export const fetchTodos = async (list: ListName): Promise<Todo[]> =>
  (await (await request(`/api/${list}`)).json()) as Todo[];

export const createTodo = (list: ListName, todo: Todo, key?: string) =>
  request(`/api/${list}`, { method: "POST", body: todo, key });

export const setDone = (list: ListName, id: string, done: boolean, key?: string) =>
  request(`/api/${list}/${encodeURIComponent(id)}`, { method: "PATCH", body: { done }, key });

export const removeTodo = (list: ListName, id: string, key?: string) =>
  request(`/api/${list}/${encodeURIComponent(id)}`, { method: "DELETE", key });

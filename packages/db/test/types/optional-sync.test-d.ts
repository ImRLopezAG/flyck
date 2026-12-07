import "../../src/register";
import { test } from "vite-plus/test";
import { createRootRoute, createRoute } from "flyck";
import type { SyncPolicy } from "../../src/sync";
import { createOutbox } from "../../src/outbox";
import { QueryClient } from "@tanstack/query-core";

test("sync is a root policy and outbox payloads follow their registered handler", () => {
  const sync: SyncPolicy = { db: { path: "typed.db", push: async () => {}, pull: async () => false } };
  const root = createRootRoute({ sync });
  createRoute({
    getParentRoute: () => root,
    path: "notes",
    // @ts-expect-error sync scheduling belongs to the root route
    sync,
  });
  const outbox = createOutbox({
    queryClient: new QueryClient(),
    handlers: {
      insert: async (_value: { title: string }) => {},
    },
  });
  void outbox.enqueue("insert", { title: "Typed" });
  // @ts-expect-error unknown handler
  void outbox.enqueue("remove", { title: "Typed" });
  // @ts-expect-error handler requires a string title
  void outbox.enqueue("insert", { title: 1 });
});

import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";
import { MMKV } from "nitro-mmkv";
import { createRootRoute, createRoute } from "flyck";
import { createAuth, requireAuth, type AuthAdapter, type AuthSession } from "@flyck/auth";
import { setMutationStorage, useSyncStatus } from "flyck/state";
import { mockBiometrics } from "@flyck/auth/testing";
import { renderRouter } from "@flyck/testing";
import { simulateNotificationTap } from "@flyck/notifications/testing";
import { createAccountOutbox } from "../src/accountOutbox";
import { chatIdFromUrl, foregroundFor } from "../src/logic";

/**
 * The app's entry connects TanStack Query's onlineManager to the network state; the harness
 * renders routes without it, so going offline drives both here.
 */
function setOnline(app: { setNetwork(state: { isConnected: boolean }): void }, isConnected: boolean) {
  app.setNetwork({ isConnected });
  onlineManager.setOnline(isConnected);
}

// The chat example's flows against the native stacks, with a test auth adapter in place of the
// dev OIDC provider. The tree mirrors the app's: login, then Chats and Settings tabs behind
// requireAuth. Sign-in through the real provider and the foreground banner are checked on device.

interface User {
  id: string;
}

function testAdapter(signedIn = false): AuthAdapter<User> {
  let session: AuthSession<User> | null = signedIn ? { user: { id: "ada" } } : null;
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  const emit = () => listeners.forEach((listener) => listener(session));
  return {
    getSession: async () => session,
    signIn: async () => {
      session = { user: { id: "ada" } };
      emit();
      return session;
    },
    signOut: async () => {
      session = null;
      emit();
    },
    getToken: async () => (session === null ? null : "token"),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const seen: Record<string, string> = {};

function routeTree(auth: ReturnType<typeof createAuth<User>>, replies: string[] = []) {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute({ auth, notification: { foreground: () => "banner" } } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login", component: screen("login") });
  const authed = createRoute({
    getParentRoute: () => root,
    id: "_authed",
    navigator: "tabs",
    middleware: [requireAuth({ redirectTo: "/login" })],
  } as never);
  const chatsTab = createRoute({ getParentRoute: () => authed, path: "chats" } as never);
  const chats = createRoute({ getParentRoute: () => chatsTab, path: "/", component: screen("chats") } as never);
  const chat = createRoute({
    getParentRoute: () => chatsTab,
    path: "$id",
    component: () => {
      const Outbox = () => {
        const sync = useSyncStatus();
        seen.outbox = `${sync.pending}`;
        return <Text>{`outbox ${sync.pending}`}</Text>;
      };
      return <Outbox />;
    },
    notification: {
      foreground: ({ notification, params }: { notification: { url?: string }; params: { id: string } }) =>
        foregroundFor(notification.url, params.id),
      onAction: ({ action, text, params }: { action: string; text?: string; params: { id: string } }) => {
        if (action === "reply" && text !== undefined) replies.push(`${params.id}: ${text}`);
      },
    },
  } as never);
  const settingsTab = createRoute({ getParentRoute: () => authed, path: "settings" } as never);
  const settings = createRoute({
    getParentRoute: () => settingsTab,
    path: "/",
    component: screen("settings"),
  } as never);
  return root.addChildren([
    login,
    authed.addChildren([chatsTab.addChildren([chats, chat]), settingsTab.addChildren([settings])]),
  ]);
}

const linking = { prefixes: ["chat://", "https://chat.example.com"] };

describe("chat example", () => {
  it("a signed-out link to a chat goes to login, then back to the chat after sign-in", async () => {
    const auth = createAuth(testAdapter());
    const app = await renderRouter({
      routeTree: routeTree(auth),
      initialUrl: "/login",
      navigationFixes: true,
      linking,
    });
    expect(await app.openUrl("chat://chats/7")).toBe(true);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    expect(app.router.state.location.search).toEqual({ redirect: "/chats/7" });
    await auth.signIn();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/chats/7"));
    app.expectInSync();
  });

  it("signing out resets the stacks to login, and back reaches no chat", async () => {
    const auth = createAuth(testAdapter(true));
    await auth.ready;
    const app = await renderRouter({
      routeTree: routeTree(auth),
      initialUrl: "/chats",
      navigationFixes: true,
      linking,
    });
    await app.router.navigate({ to: "/chats/$id", params: { id: "2" } } as never);
    await app.settle();
    await auth.signOut();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    await app.settle();
    app.dispatchNative({ type: "GO_BACK" });
    await app.settle();
    expect(app.router.state.location.pathname.startsWith("/chats")).toBe(false);
  });

  it("a notification's reply action reaches the chat with the typed text", async () => {
    const auth = createAuth(testAdapter(true));
    await auth.ready;
    const replies: string[] = [];
    const app = await renderRouter({
      routeTree: routeTree(auth, replies),
      initialUrl: "/settings",
      navigationFixes: true,
      linking,
    });
    await simulateNotificationTap(app, "chat://chats/3", { action: "reply", text: "On my way" });
    expect(replies).toEqual(["3: On my way"]);
  });

  it("a notification for the open chat stays silent and one for another chat shows a banner", () => {
    expect(chatIdFromUrl("chat://chats/3")).toBe("3");
    expect(foregroundFor("chat://chats/3", "3")).toBe("none");
    expect(foregroundFor("chat://chats/4", "3")).toBe("banner");
  });

  it("a message sent offline waits in the MMKV outbox and sends once online", async () => {
    const store = new MMKV({ id: "chat-harness.outbox" });
    store.clearAll();
    const sent: string[] = [];
    const queryClient = new QueryClient();
    queryClient.setMutationDefaults(["send-message"], {
      mutationFn: async (variables: { text: string }) => void sent.push(variables.text),
    });
    const outbox = createAccountOutbox(store, queryClient);
    outbox.setAccount("ada");
    setMutationStorage(outbox.storage);
    // As the app's provider does: a mounted client resumes paused mutations once back online.
    queryClient.mount();
    const auth = createAuth(testAdapter(true));
    await auth.ready;
    const app = await renderRouter({
      routeTree: routeTree(auth),
      initialUrl: "/chats/1",
      navigationFixes: true,
      linking,
      context: { queryClient },
    });
    setOnline(app, false);
    void new MutationObserver<void, Error, { owner: string; text: string }>(queryClient, {
      mutationKey: ["send-message"],
    })
      .mutate({ owner: "ada", text: "hello" })
      .catch(() => {});
    await waitFor(() => expect(seen.outbox).toBe("1"));
    expect(store.getAllKeys().length).toBeGreaterThan(1);
    expect(sent).toEqual([]);
    setOnline(app, true);
    await waitFor(() => expect(sent).toEqual(["hello"]));
    await waitFor(() => expect(seen.outbox).toBe("0"));
    queryClient.unmount();
    setMutationStorage(undefined);
  });

  it("a message one account queued offline is not sent or shown after another account signs in", async () => {
    const store = new MMKV({ id: "chat-harness.accounts" });
    store.clearAll();
    const sent: string[] = [];
    const queryClient = new QueryClient();
    const outbox = createAccountOutbox(store, queryClient);
    queryClient.setMutationDefaults(["send-message"], {
      mutationFn: async (variables: { owner: string; text: string }) =>
        void sent.push(`${variables.text} by ${variables.owner} as ${outbox.account()}`),
    });
    outbox.setAccount("ada");
    setMutationStorage(outbox.storage);
    const auth = createAuth(testAdapter(true));
    await auth.ready;
    const app = await renderRouter({
      routeTree: routeTree(auth),
      initialUrl: "/chats/1",
      navigationFixes: true,
      linking,
      context: { queryClient },
    });
    setOnline(app, false);
    void new MutationObserver<void, Error, { owner: string; text: string }>(queryClient, {
      mutationKey: ["send-message"],
    })
      .mutate({ owner: "ada", text: "from ada" })
      .catch(() => {});
    await waitFor(() => expect(queryClient.getMutationCache().getAll().length).toBe(1));
    outbox.setAccount(null);
    outbox.setAccount("grace");
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    setOnline(app, true);
    await app.settle();
    expect(sent).toEqual([]);
    outbox.setAccount("ada");
    await waitFor(() => expect(sent).toEqual(["from ada by ada as ada"]));
    setMutationStorage(undefined);
  });

  it("with the app lock on, a cold start shows the lock until biometrics pass", async () => {
    const mock = mockBiometrics();
    try {
      const auth = createAuth(testAdapter(true), {
        biometric: { enabled: () => true, lockAfter: "30s", prompt: "Unlock Chat" },
      });
      mock.next("cancel");
      // Nothing protected mounts under a locked cold start, so the navigators mount after the unlock.
      const rendering = renderRouter({
        routeTree: routeTree(auth),
        initialUrl: "/chats",
        navigationFixes: true,
        linking,
      });
      await waitFor(() => expect(auth.lock!.status()).toBe("locked"));
      await auth.lock!.unlock();
      const app = await rendering;
      await app.settle();
      expect(auth.lock!.status()).not.toBe("locked");
      expect(app.router.state.location.pathname).toBe("/chats");
    } finally {
      mock.restore();
    }
  });

  it("with the app lock on, time in the background locks the app again", async () => {
    const mock = mockBiometrics();
    try {
      let now = 0;
      const auth = createAuth(testAdapter(true), {
        biometric: { enabled: () => true, lockAfter: "30s", prompt: "Unlock Chat" },
        now: () => now,
      });
      const app = await renderRouter({
        routeTree: routeTree(auth),
        initialUrl: "/chats",
        navigationFixes: true,
        linking,
      });
      await app.settle();
      app.setAppState("background");
      now += 60_000;
      mock.next("cancel");
      app.setAppState("active");
      await waitFor(() => expect(auth.lock!.status()).toBe("locked"));
    } finally {
      mock.restore();
    }
  });
});

import "@flyck/ui/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { subscribeAppState } from "flyck/kit";
import { createSocket, type Socket } from "flyck/socket";
import { renderRouter } from "@flyck/testing";

// flyck/socket against scripts/ws-echo.ts on 127.0.0.1:8124, which echoes messages and closes the
// connection on "drop". Harnesses render without flyck/entry, so there is no primary window and
// the default foreground signal never fires here: the foreground tests follow the test router's
// window instead, which `app.setAppState` drives. The default signal is covered by unit tests.

const URL = "ws://127.0.0.1:8124/";

function routeTree() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>socket</Text> });
  return root.addChildren([home]);
}

async function echo(socket: Socket, text: string) {
  const received = new Promise<unknown>((resolve) => {
    const stop = socket.on("message", (data) => {
      stop();
      resolve(data);
    });
  });
  await socket.send(text);
  return received;
}

const reaches = (socket: Socket, state: Socket["state"], timeout = 4000) =>
  waitFor(() => expect(socket.state).toBe(state), { timeout });

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(() => resolve(), ms));

describe("flyck/socket", () => {
  it("opens and echoes a message", async () => {
    const socket = createSocket(URL);
    try {
      await reaches(socket, "open");
      expect(await echo(socket, "ping")).toBe("ping");
    } finally {
      socket.close();
    }
  });

  it("reconnects by itself after the server drops the connection", async () => {
    const socket = createSocket(URL);
    const states: string[] = [];
    socket.on("state", (state) => states.push(state));
    try {
      await reaches(socket, "open");
      await socket.send("drop");
      await waitFor(() => expect(states).toContain("waiting"));
      await reaches(socket, "open");
      expect(await echo(socket, "again")).toBe("again");
      expect(states).toEqual(["open", "waiting", "connecting", "open"]);
    } finally {
      socket.close();
    }
  });

  it("stays paused in the background and reconnects in the foreground", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/" });
    const windowId = app.router.windowId;
    const socket = createSocket(URL, { subscribeAppState: (listener) => subscribeAppState(windowId, listener) });
    try {
      await reaches(socket, "open");
      app.setAppState("background");
      await socket.send("drop");
      await reaches(socket, "paused");
      // Longer than the first backoff: a waiting socket would have reconnected by now.
      await pause(1500);
      expect(socket.state).toBe("paused");
      app.setAppState("active");
      await reaches(socket, "open");
      expect(await echo(socket, "back")).toBe("back");
    } finally {
      socket.close();
      app.setAppState("active");
    }
  });

  it("waits for the network when offline and reconnects when it returns", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/" });
    const socket = createSocket(URL);
    try {
      await reaches(socket, "open");
      app.setNetwork({ isConnected: false });
      await socket.send("drop");
      await reaches(socket, "waiting");
      await pause(1500);
      expect(socket.state).toBe("waiting");
      app.setNetwork({ isConnected: true });
      await reaches(socket, "open");
    } finally {
      socket.close();
      app.setNetwork({ isConnected: true });
    }
  });

  it("rejects a send while reconnecting and stays closed after close()", async () => {
    const socket = createSocket(URL);
    await reaches(socket, "open");
    await socket.send("drop");
    await reaches(socket, "waiting");
    await expect(socket.send("lost")).rejects.toThrow(/not open/);
    socket.close();
    await pause(1500);
    expect(socket.state).toBe("closed");
  });
});

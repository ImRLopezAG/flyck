import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { useNetwork, useSyncStatus } from "flyck/state";
import { renderRouter } from "@flyck/testing";

// Offline behaviour through @flyck/testing's setNetwork: hooks and routes follow the
// reported network. The device scenarios (real airplane mode, a kill with queued mutations) are
// verified by hand on iOS and Android; see the plan's U53.

const seen: Record<string, string> = {};

const shows = (name: string, text: string) => waitFor(() => expect(seen[name]).toBe(text));

function routeTree() {
  const root = createRootRoute({ offline: "cache" } as never);
  const Feed = () => {
    seen.feed = "feed data";
    return <Text>feed data</Text>;
  };
  const OfflineFeed = () => {
    seen.feed = "feed offline";
    return <Text>feed offline</Text>;
  };
  const Notes = () => {
    seen.notes = "notes cached";
    const network = useNetwork();
    const sync = useSyncStatus();
    seen.network = `${String(network.isConnected)} ${network.type} ${String(network.isExpensive)}`;
    seen.sync = `${sync.pending} ${sync.failed}`;
    return <Text>{`notes ${seen.network}`}</Text>;
  };
  const feed = createRoute({
    getParentRoute: () => root,
    path: "feed",
    offline: "block",
    offlineComponent: OfflineFeed,
    component: Feed,
  } as never);
  const notes = createRoute({ getParentRoute: () => root, path: "notes", component: Notes });
  return root.addChildren([feed, notes]);
}

describe("offline routes", () => {
  it("a blocked route shows its offlineComponent offline and its data again online", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/feed" });
    await shows("feed", "feed data");
    app.setNetwork({ isConnected: false });
    await shows("feed", "feed offline");
    app.setNetwork({ isConnected: true });
    await shows("feed", "feed data");
  });

  it("useNetwork reports offline, online and a metered connection, and a cached route keeps rendering", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/notes" });
    await shows("network", "true wifi false");
    app.setNetwork({ isConnected: false });
    await shows("network", "false none false");
    expect(seen.notes).toBe("notes cached");
    app.setNetwork({ isConnected: true, type: "cellular", isExpensive: true });
    await shows("network", "true cellular true");
    expect(seen.sync).toBe("0 0");
  });
});

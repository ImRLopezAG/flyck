import "@flyck/devtools/register";
// search-indexing — begin
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import "@flyck/spotlight/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { spotlight } from "@flyck/spotlight";
import { renderRouter, simulateDeepLink } from "@flyck/testing";

// The real system index (CoreSpotlight on iOS, an AppSearch corpus on Android) through the router:
// a visited page is searchable, `index: false` and `spotlight.remove` take pages out, an
// expired entry is gone, and a result opens through `openUrl` with source `search`.

const screen = (name: string) => () => <Text>{name}</Text>;

function routeTree() {
  const root = createRootRoute({ notFoundComponent: screen("not found") });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: screen("home") });
  const note = createRoute({
    getParentRoute: () => root,
    path: "notes/$id",
    loader: ({ params }) => ({ title: `Harness note ${params.id}` }),
    index: ({ loaderData }) => ({ title: loaderData!.title, keywords: ["harnessword"] }),
    component: screen("note"),
  });
  const hidden = createRoute({
    getParentRoute: () => root,
    path: "hidden",
    index: false,
    screen: { title: "Harness hidden page" },
    component: screen("hidden"),
  });
  return root.addChildren([home, note, hidden]);
}

const found = async (text: string) => (await spotlight.query(text, 20)).map((entry) => entry.href);

describe("search indexing", () => {
  it("indexes a visited page, keeps index: false out, removes an entry and drops an expired one", async () => {
    await spotlight.removeAll();
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/", linking: { prefixes: ["myapp://"] } });
    expect(await simulateDeepLink(app, "myapp://notes/42")).toBe(true);
    await waitFor(async () => expect(await found("Harness note 42")).toEqual(["/notes/42"]), { timeout: 10000 });
    // A keyword finds a page as its title does, on both platforms.
    expect(await found("harnessword")).toEqual(["/notes/42"]);
    expect(await simulateDeepLink(app, "myapp://hidden")).toBe(true);
    await spotlight.index({
      to: "/notes/$id",
      params: { id: "7" },
      title: "Harness manual",
      expires: Date.now() + 4000,
    } as never);
    await waitFor(async () => expect(await found("Harness manual")).toEqual(["/notes/7"]), { timeout: 10000 });
    expect(await found("Harness hidden")).toEqual([]);
    await spotlight.remove({ to: "/notes/$id", params: { id: "42" } } as never);
    await waitFor(async () => expect(await found("Harness note 42")).toEqual([]), { timeout: 10000 });
    await waitFor(async () => expect(await found("Harness manual")).toEqual([]), { timeout: 15000 });
    await spotlight.removeAll();
    app.expectInSync();
    // The manual entry needs its 4 s to expire, which alone nearly fills the default timeout.
  }, 30000);

  it("opens a result through openUrl with source search, and a refused result stays closed", async () => {
    const app = await renderRouter({
      routeTree: routeTree(),
      initialUrl: "/",
      linking: { prefixes: ["myapp://"], filter: (url) => !url.startsWith("/hidden") },
    });
    expect(await app.router.openUrl("/notes/42", { source: "search" })).toBe(true);
    expect(app.router.state.location.pathname).toBe("/notes/42");
    expect(app.router.state.location.state.source).toBe("search");
    expect(await app.router.openUrl("/hidden", { source: "search" })).toBe(false);
    expect(app.router.state.location.pathname).toBe("/notes/42");
    app.expectInSync();
  });
});
// search-indexing — end

import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, fn, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";

// Android predictive back: every back gesture shows the peek of the screen below unless the top
// screen prevents removal. A cancelled gesture is handled natively and never reaches JavaScript;
// a completed one reports one pop. A prevented screen gets no peek, and the gesture becomes an
// attempt that `onBeforeRemove` sees. The harness cannot swipe, so it sends what each gesture
// reports; the peek itself is checked with real edge swipes on the emulator.

type BeforeRemove = { preventDefault: () => void };

function routes(onBeforeRemove: (event: BeforeRemove) => void) {
  const screen = (name: string) => () => <Text>{name}</Text>;
  const root = createRootRoute();
  const list = createRoute({ getParentRoute: () => root, path: "/", component: screen("list") });
  const detail = createRoute({ getParentRoute: () => root, path: "detail", component: screen("detail") });
  const draft = createRoute({
    getParentRoute: () => root,
    path: "draft",
    onBeforeRemove,
    component: screen("draft"),
  } as never);
  return root.addChildren([list, detail, draft]);
}

const hrefs = (app: Awaited<ReturnType<typeof renderRouter>>) =>
  app.router.outlets.snapshot().outlets.main!.map((entry) => entry.href);
const nativeDepth = (app: Awaited<ReturnType<typeof renderRouter>>) => app.nativeState()?.routes.length;

async function openDetail(onBeforeRemove = fn((_event: BeforeRemove) => {})) {
  const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/", navigationFixes: true });
  await app.router.navigate({ to: "/detail" } as never);
  await app.settle();
  expect(hrefs(app)).toEqual(["/", "/detail"]);
  expect(nativeDepth(app)).toBe(2);
  return app;
}

describe("predictive-back", () => {
  it("a back gesture started then cancelled leaves the location and native stack unchanged", async () => {
    const app = await openDetail();
    await app.swipeBack({ cancel: true });
    expect(app.router.state.location.pathname).toBe("/detail");
    expect(hrefs(app)).toEqual(["/", "/detail"]);
    expect(nativeDepth(app)).toBe(2);
    app.expectInSync();
  });

  it("a back gesture started then completed pops one screen and syncs", async () => {
    const app = await openDetail();
    await app.swipeBack();
    expect(app.router.state.location.pathname).toBe("/");
    expect(hrefs(app)).toEqual(["/"]);
    expect(nativeDepth(app)).toBe(1);
    app.expectInSync();
  });

  it("on a prevented screen the gesture is an attempt that reaches onBeforeRemove and keeps the screen", async () => {
    const onBeforeRemove = fn((event: BeforeRemove) => event.preventDefault());
    const app = await renderRouter({ routeTree: routes(onBeforeRemove), initialUrl: "/draft", navigationFixes: true });
    await app.settle();
    const depth = nativeDepth(app);
    app.dispatchNative({ type: "GO_BACK" });
    await new Promise<void>((resolve) => setTimeout(resolve, 800));
    expect(onBeforeRemove).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
    expect(nativeDepth(app)).toBe(depth);
    app.expectInSync();
  });
});

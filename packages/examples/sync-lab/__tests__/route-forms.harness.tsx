import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import type { ReactNode } from "react";
import { describe, expect, fn, it, waitFor } from "nitro-ui-harness";
import { ScrollViewContent, Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useRouter } from "flyck";
import { useRouteForm } from "@flyck/forms";
import { ScrollView, TextField } from "@flyck/ui";
import { tapTab } from "nitro-ui-navigation";
import { renderRouter } from "@flyck/testing";

// A form with preventLeave asks before its screen closes with unsaved changes. The harness
// cannot swipe or press keys, so a removal attempt is the GO_BACK the back button, a back swipe,
// Android Back and a sheet swipe-down send; the gestures and the keyboard run on the device.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Confirm = () => boolean | Promise<boolean>;

const edits: { set?: (value: string) => void; submit?: () => Promise<void> } = {};

function Draft({ confirm }: { confirm: Confirm }) {
  const router = useRouter();
  const form = useRouteForm({
    defaultValues: { title: "Groceries" },
    preventLeave: { confirm },
    onSubmit: () => router.history.back(),
  });
  edits.set = (value) => form.setFieldValue("title", value);
  edits.submit = () => form.handleSubmit();
  return (
    <ScrollView>
      <ScrollViewContent>
        <form.Field name="title">
          {(field) => <TextField value={field.state.value} onChangeText={field.handleChange} returnKeyType="next" />}
        </form.Field>
        <TextField value="" returnKeyType="done" />
        <Text>draft</Text>
      </ScrollViewContent>
    </ScrollView>
  );
}

function routes(confirm: Confirm, presentation?: "sheet") {
  const root = createRootRoute();
  const list = createRoute({ getParentRoute: () => root, path: "/" });
  const Component = (): ReactNode => <Draft confirm={confirm} />;
  const draft = createRoute({
    getParentRoute: () => root,
    path: "draft",
    component: Component,
    keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
    ...(presentation === undefined ? {} : { presentation, sheet: { detents: ["medium", "large"] } }),
  } as never);
  return root.addChildren([list, draft]);
}

async function open(confirm: Confirm, presentation?: "sheet", navigationFixes = true) {
  const app = await renderRouter({
    routeTree: routes(confirm, presentation),
    initialUrl: "/draft",
    navigationFixes,
  });
  await app.settle();
  return app;
}

async function edit(app: Awaited<ReturnType<typeof renderRouter>>) {
  edits.set!("Groceries and milk");
  await app.settle();
}

describe("route forms", () => {
  it("a back attempt with unsaved changes asks, and keeping editing keeps the screen", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm);
    await edit(app);
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
    app.expectInSync();
  });

  it("discarding leaves the screen", async () => {
    const confirm = fn(() => true);
    const app = await open(confirm);
    await edit(app);
    app.dispatchNative({ type: "GO_BACK" });
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("a sheet swipe-down with unsaved changes asks first", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm, "sheet");
    await edit(app);
    await app.dismissSheet().catch(() => {});
    await pause(800);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
  });

  it("without changes, back leaves without asking", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm);
    await app.nativeBack();
    expect(app.router.state.location.pathname).toBe("/");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a submit's own navigation leaves without asking", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm);
    await edit(app);
    await edits.submit!();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a router back with unsaved changes asks too", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm);
    await edit(app);
    app.router.history.back();
    await pause(500);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
  });
});

// The default configuration leaves navigationFixes off; leave confirmation must not depend on it.
describe("route forms without navigationFixes", () => {
  it("a back attempt with unsaved changes asks, and keeping editing keeps the screen", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm, undefined, false);
    await edit(app);
    app.dispatchNative({ type: "GO_BACK" });
    await pause(800);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
    app.expectInSync();
  });

  it("discarding leaves the screen", async () => {
    const confirm = fn(() => true);
    const app = await open(confirm, undefined, false);
    await edit(app);
    app.dispatchNative({ type: "GO_BACK" });
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"), { timeout: 3000 });
    await app.settle();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("a router back with unsaved changes asks too", async () => {
    const confirm = fn(() => false);
    const app = await open(confirm, undefined, false);
    await edit(app);
    app.router.history.back();
    await pause(500);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/draft");
  });
});

/** `_tabs` → Lists (`/lists`, `/lists/draft`) and Other (`/other`), opened on the draft. */
async function openInTab(confirm: Confirm) {
  const root = createRootRoute();
  const tabs = createRoute({ getParentRoute: () => root, id: "_tabs", navigator: "tabs" } as never);
  const lists = createRoute({ getParentRoute: () => tabs, path: "lists" } as never);
  const list = createRoute({ getParentRoute: () => lists, path: "/" } as never);
  const Component = (): ReactNode => <Draft confirm={confirm} />;
  const draft = createRoute({ getParentRoute: () => lists, path: "draft", component: Component } as never);
  const other = createRoute({ getParentRoute: () => tabs, path: "other" } as never);
  const routeTree = root.addChildren([tabs.addChildren([lists.addChildren([list, draft]), other])]);
  const app = await renderRouter({ routeTree, initialUrl: "/lists/draft" });
  await app.settle();
  return app;
}

/** Taps the first tab once the bar shows; it can still be coming in after the first render. */
const tapFirstTab = () => waitFor(() => tapTab(0), { timeout: 5000 });

describe("route forms inside a tab", () => {
  it("tapping the selected tab with unsaved changes asks, and keeping editing keeps the screen", async () => {
    const confirm = fn(() => false);
    const app = await openInTab(confirm);
    await edit(app);
    await tapFirstTab();
    await pause(1200);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe("/lists/draft");
    app.expectInSync();
  });

  it("tapping the selected tab without changes pops to the tab's root", async () => {
    const confirm = fn(() => false);
    const app = await openInTab(confirm);
    // A tap before the native stack has pushed the launch screen finds nothing to pop.
    await waitFor(() => app.expectInSync(), { timeout: 5000 });
    await tapFirstTab();
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/lists"), { timeout: 5000 });
    expect(confirm).not.toHaveBeenCalled();
  });
});

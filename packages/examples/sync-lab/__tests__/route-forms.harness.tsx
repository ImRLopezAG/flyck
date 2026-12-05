import type { ReactNode } from "react";
import { describe, expect, fn, it, waitFor } from "nitro-ui-harness";
import { ScrollViewContent, Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute, useRouter } from "nitro-router";
import { useRouteForm } from "nitro-router/form";
import { ScrollView, TextField } from "nitro-router/ui";
import { renderRouter } from "nitro-router/testing";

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
          {(field) => (
            <TextField
              value={field.state.value}
              onChangeText={field.handleChange}
              returnKeyType="next"
            />
          )}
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
    ...(presentation === undefined
      ? {}
      : { presentation, sheet: { detents: ["medium", "large"] } }),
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

import { expect, it, vi } from "vite-plus/test";
import type { ReactElement } from "react";
import type { AnyFlyck } from "flyck";
import { routeTree, loads } from "../test/fixtures/gated-app";
import { renderRouter } from "./index";

vi.mock("virtual:flyck/slots", () => ({ slots: [] }));
vi.mock("flyck/kit/testing", async () => {
  const { createContext } = await import("react");
  return { Root: () => null, NativeProbeContext: createContext(null) };
});
vi.mock("nitro-ui-harness", () => ({
  // The native renderer mounts Root and reports a container. Keep that boundary in memory;
  // route creation, package registration, navigation and middleware run unchanged.
  render: async (
    element: ReactElement<{ value: { state: unknown }; children: ReactElement<{ getRouter(): AnyFlyck }> }>,
  ) => {
    const router = element.props.children.props.getRouter();
    element.props.value.state = { key: "test", index: 0, routes: [] };
    await router.load();
  },
  waitFor: async (check: () => void) => check(),
}));

it("enforces the app route tree's installed flag gate through the testing entry", async () => {
  const app = await renderRouter({ routeTree });
  await app.router.navigate({ to: "/premium" } as never);
  expect(loads).toEqual([]);
  const match = app.router.state.matches.at(-1);
  expect(match?.status).toBe("error");
  expect(match?.error).toEqual(new Error('flyck: a route sets flag "premium" but __root sets no `flags`.'));
  app.router.disconnect();
});

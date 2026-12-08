import { expect, it, vi } from "vite-plus/test";
import type { ReactElement } from "react";
import type { AnyFlyck } from "flyck";
import { routeTree } from "../test/fixtures/gated-app";
import { renderRouter } from "./index";

const installed = vi.hoisted(() => [] as unknown[]);
vi.mock("flyck/kit", async (importOriginal) => {
  const kit = await importOriginal<typeof import("flyck/kit")>();
  return {
    ...kit,
    setNavigationStateStore: (store: Parameters<typeof kit.setNavigationStateStore>[0]) => {
      installed.push(store);
      kit.setNavigationStateStore(store);
    },
  };
});
vi.mock("virtual:flyck/slots", () => ({ slots: [] }));
vi.mock("flyck/kit/testing", async () => {
  const { createContext } = await import("react");
  return { Root: () => null, NativeProbeContext: createContext(null) };
});
vi.mock("nitro-ui-harness", () => ({
  render: async (
    element: ReactElement<{ value: { state: unknown }; children: ReactElement<{ getRouter(): AnyFlyck }> }>,
  ) => {
    const router = element.props.children.props.getRouter();
    element.props.value.state = { key: "test", index: 0, routes: [] };
    await router.load();
  },
  waitFor: async (check: () => void) => check(),
}));

it("removes the test's navigation state store once the router has read it", async () => {
  const app = await renderRouter({ routeTree, restoreState: { enabled: true } as never });
  expect(installed).toHaveLength(2);
  expect(installed[0]).toBeDefined();
  expect(installed.at(-1)).toBeUndefined();
  app.router.disconnect();
});

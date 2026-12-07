import { expect, it, vi } from "vite-plus/test";
import { extensionRegistry } from "flyck/kit";
import "./register";

vi.mock("./client", () => ({ connectDevtools: vi.fn(() => ({ reportNative() {}, dispose() {} })) }));
vi.mock("./relaunch", () => ({ nativeRelaunch: vi.fn() }));
vi.mock("./overlay", () => ({ DevtoolsOverlay: () => null }));

it("places the development overlay at the inspector layer, below the lock layer", () => {
  const extension = extensionRegistry.extensions().find((extension) => extension.name === "@flyck/devtools")!;
  expect(extension.overlays?.[0]?.layer).toBe(10);
  vi.stubEnv("NODE_ENV", "production");
  expect(extension.overlays?.[0]?.enabled?.({} as never)).toBe(false);
  vi.unstubAllEnvs();
});

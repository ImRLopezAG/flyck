import { expect, test, vi } from "vite-plus/test";
import config from "../nitro.json";
const host = vi.hoisted(() => ({ getHybridClass: vi.fn(() => class {}) }));
vi.mock("nitro-core", () => ({ NitroModules: host }));
import { loadHybrid } from "../src/hybrid";
test("the loader uses this native module namespace", () => {
  loadHybrid("Probe");
  expect(host.getHybridClass).toHaveBeenCalledWith(`${config.cxxNamespace.join(".")}.Probe`);
});

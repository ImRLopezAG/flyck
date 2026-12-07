import { beforeEach, expect, it, vi } from "vite-plus/test";
import { NitroModules } from "nitro-core";
import { Application } from "nitro-ui-renderer";
import { loadHybrid } from "flyck/kit";
import { nativeRelaunch } from "./relaunch";

vi.mock("flyck/kit", () => ({ loadHybrid: vi.fn() }));
vi.mock("nitro-ui-renderer", () => ({ Application: { reloadRuntime: vi.fn() } }));
vi.mock("nitro-core", () => ({ NitroModules: { getHybridClass: vi.fn() } }));

const calls: string[] = [];
const urls = { prepareRelaunch: vi.fn(() => calls.push("urls")) };
const state = { prepareRelaunch: vi.fn(() => calls.push("state")) };

beforeEach(() => {
  calls.length = 0;
  vi.clearAllMocks();
  vi.mocked(loadHybrid).mockImplementation(((name: string) =>
    name === "IncomingUrls" ? urls : state) as typeof loadHybrid);
  vi.mocked(Application.reloadRuntime).mockImplementation(() => {
    calls.push("reload");
  });
});

it("has the dev client reopen its current server after the reload instead of showing the server list", () => {
  const devBundles = {
    getServerURL: vi.fn(() => "http://localhost:8095"),
    isSavedBundle: vi.fn(() => false),
    openAfterRestart: vi.fn(() => calls.push("openAfterRestart")),
  };
  vi.mocked(NitroModules.getHybridClass).mockReturnValue(devBundles as never);

  nativeRelaunch()?.({ windowId: "main", url: "app://notes", restore: false });

  expect(NitroModules.getHybridClass).toHaveBeenCalledWith("dev.DevBundles");
  expect(devBundles.openAfterRestart).toHaveBeenCalledExactlyOnceWith("http://localhost:8095", false);
  expect(urls.prepareRelaunch).toHaveBeenCalledWith("app://notes");
  expect(state.prepareRelaunch).toHaveBeenCalledWith("main", false);
  expect(calls).toEqual(["urls", "state", "openAfterRestart", "reload"]);
});

it("still reloads when there is no dev client, as in a release build", () => {
  vi.mocked(NitroModules.getHybridClass).mockImplementation(() => {
    throw new Error("Debug bundles are unavailable in Release.");
  });

  nativeRelaunch()?.({ windowId: "main", restore: true });

  expect(calls).toEqual(["urls", "state", "reload"]);
});

it("is undefined without flyck's native module", () => {
  vi.mocked(loadHybrid).mockReturnValue(undefined);
  expect(nativeRelaunch()).toBeUndefined();
});

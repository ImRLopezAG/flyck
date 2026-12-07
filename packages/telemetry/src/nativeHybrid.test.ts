import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { expect, it, vi } from "vite-plus/test";
import { NitroModules } from "nitro-core";
import { createTelemetryNative } from "./native";
it("loads the package namespace declared to nitrogen", () => {
  const config = JSON.parse(readFileSync(new URL("../nitro.json", import.meta.url), "utf8"));
  const loader = vi.spyOn(NitroModules, "getHybridClass");
  try {
    createTelemetryNative();
    expect(loader).toHaveBeenCalledWith(`${config.cxxNamespace.join(".")}.RouterTelemetry`);
    expect(config.cxxNamespace).toEqual(["flyck_telemetry"]);
  } finally {
    loader.mockRestore();
  }
});
it("declares native launch before JavaScript without a core telemetry subscriber", () => {
  const declaration = JSON.parse(readFileSync(new URL("../flyck-module.json", import.meta.url), "utf8"));
  expect(declaration.ios.appDelegateSubscribers).toEqual([
    { class: "TelemetryAppDelegateSubscriber", priority: "early" },
  ]);
  const core = JSON.parse(readFileSync(new URL("../../flyck/flyck-module.json", import.meta.url), "utf8"));
  expect(JSON.stringify(core)).not.toContain("Telemetry");
});

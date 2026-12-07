import { expect, it } from "vite-plus/test";
import { defineExtension } from "flyck/kit";
import { inspectorContributions } from "./contributions";

it("lists only registered feature panels and reads their contributed snapshots", () => {
  expect(inspectorContributions()).toEqual({ panels: [], state: {} });
  const stop = defineExtension({
    name: "test-session",
    devtools: { panels: ["Session"], snapshot: () => ({ auth: { status: "signedOut" } }) },
  });
  expect(inspectorContributions()).toEqual({ panels: ["Session"], state: { auth: { status: "signedOut" } } });
  stop();
  expect(inspectorContributions()).toEqual({ panels: [], state: {} });
});

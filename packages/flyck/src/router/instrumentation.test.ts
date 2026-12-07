import { expect, it } from "vite-plus/test";
import { observeInstrumentation, publishInstrumentation } from "./instrumentation";
import { publishAuth } from "../extensions/session";
it("delivers feature summaries and stops after unsubscribe", () => {
  const seen: unknown[] = [];
  const stop = observeInstrumentation((event) => seen.push(event));
  publishAuth({ status: "signedIn", userId: "bus-user" });
  publishInstrumentation({ type: "exposure", experiment: "welcome", variant: "b", adapter: "local" });
  publishInstrumentation({ type: "purchase", name: "purchase", properties: { product: "premium" } });
  stop();
  publishInstrumentation({ type: "purchase", name: "restore", properties: {} });
  expect(seen).toEqual([
    { type: "auth", status: "signedIn", userId: "bus-user" },
    { type: "exposure", experiment: "welcome", variant: "b", adapter: "local" },
    { type: "purchase", name: "purchase", properties: { product: "premium" } },
  ]);
});

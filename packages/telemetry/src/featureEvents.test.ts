import "../test/register";
import { expect, it } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter } from "flyck";
import { publishInstrumentation } from "flyck/kit";
import { telemetry, type TelemetryEvent } from "./index";

it("delivers exposure and purchase bus events and resets identity on sign-out", async () => {
  const sent: TelemetryEvent[] = [];
  const root = createRootRoute({
    telemetry: {
      consent: true,
      adapters: [
        {
          name: "capture",
          send: (events) => {
            sent.push(...events);
          },
        },
      ],
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: "/" })]),
    initialHref: "/",
  });
  try {
    publishInstrumentation({ type: "auth", status: "signedIn", userId: "test-user" });
    publishInstrumentation({ type: "exposure", experiment: "checkout", variant: "green", adapter: "custom" });
    publishInstrumentation({ type: "auth", status: "signedOut" });
    publishInstrumentation({ type: "purchase", name: "purchase", properties: { product: "premium" } });
    await telemetry.flush();
    expect(sent.find((event) => event.name === "experiment_exposure")).toMatchObject({
      userId: "test-user",
      properties: { experiment: "checkout", variant: "green", adapter: "custom" },
    });
    expect(sent.find((event) => event.name === "purchase")).toMatchObject({
      userId: undefined,
      properties: { product: "premium" },
    });
  } finally {
    router.disconnect();
  }
});

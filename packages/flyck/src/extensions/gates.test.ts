import { expect, it } from "vite-plus/test";
import { orderedGates } from "./gates";
import { defineExtension } from "./define";
import { withMiddleware } from "../middleware/compose";

it("orders phases while preserving order within a phase", () => {
  const gates = ["final", "pre", "post", "route", "pre"].map((phase, index) => ({ phase, index })) as never;
  expect(orderedGates(gates).map((gate) => (gate as unknown as { index: number }).index)).toEqual([1, 4, 3, 2, 0]);
});

it("runs phased gates and route middleware before beforeLoad with full navigation arguments", async () => {
  const events: string[] = [];
  const stops = ["final", "pre", "post", "route", "pre"].map((phase, index) =>
    defineExtension({
      name: `gate-${index}`,
      gates: [
        {
          phase: phase as "pre",
          run: () => (args) => {
            events.push(`${phase}-${index}:${args.cause}`);
          },
        },
      ],
    }),
  );
  try {
    const options = withMiddleware({
      middleware: [
        {
          "~types": undefined as never,
          dependencies: [],
          run: (args: any) => {
            events.push("middleware");
            return args.next({ context: { added: true } });
          },
        },
      ],
      beforeLoad: (args: any) => {
        events.push("beforeLoad");
        expect(args.context.added).toBe(true);
      },
    });
    await (options.beforeLoad as (args: any) => unknown)({ context: {}, params: {}, location: {}, cause: "stay" });
    expect(events).toEqual([
      "pre-1:stay",
      "pre-4:stay",
      "route-3:stay",
      "middleware",
      "post-2:stay",
      "final-0:stay",
      "beforeLoad",
    ]);
  } finally {
    for (const stop of stops) stop();
  }
});

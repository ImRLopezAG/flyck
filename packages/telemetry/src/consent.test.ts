import "../test/register";
import { expect, it, vi } from "vite-plus/test";
import { NitroModules } from "nitro-core";
import { createTelemetry } from "./core";
import { createTelemetryNative } from "./native";

it.each([undefined, "false", "true"])(
  "synchronizes resolved consent (%s) before native delivery",
  async (persisted) => {
    const choices: boolean[] = [];
    const setConsent = vi.fn((value: boolean) => choices.push(value));
    const hybrid = { setConsent, observeConnectivity: vi.fn(), firstDraw: vi.fn() };
    const loader = vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(
      class {
        constructor() {
          return hybrid;
        }
      } as never,
    );
    try {
      const native = createTelemetryNative();
      const values = new Map(persisted === undefined ? [] : [["consent", persisted]]);
      const delivered: boolean[] = [];
      const client = createTelemetry(
        {
          consent: true,
          adapters: [
            {
              name: "test",
              send: () => {
                delivered.push(choices.at(-1)!);
              },
            },
          ],
        },
        {
          getString: (key) => values.get(key),
          set: (key, value) => {
            values.set(key, value);
          },
        },
        native?.setConsent,
      );
      expect(choices).toEqual([persisted !== "false"]);
      client.setOnline(false);
      client.track("offline");
      client.setConsent(false);
      expect(choices.at(-1)).toBe(false);
      expect(values.get("consent")).toBe("false");
      client.setOnline(true);
      await client.flush();
      expect(delivered).toEqual([]);
      client.setConsent(true);
      await client.flush();
      expect(choices).toEqual([persisted !== "false", false, true]);
      // Events from before the revocation are gone; only post-consent events are delivered.
      expect(delivered).toEqual([]);
      expect(JSON.parse(values.get("queue")!)).toEqual([]);
      client.track("after");
      await client.flush();
      expect(delivered).toEqual([true]);
    } finally {
      loader.mockRestore();
    }
  },
);

it("keeps JS telemetry usable when the native module is absent", () => {
  expect(createTelemetryNative()).toBeUndefined();
  const client = createTelemetry({ adapters: [], consent: false }, { getString: () => undefined, set: () => {} });
  expect(() => client.setConsent(true)).not.toThrow();
});

vi.mock("nitro-mmkv", () => ({
  MMKV: class {
    private values = new Map<string, string>();
    getString(key: string) {
      return this.values.get(key);
    }
    set(key: string, value: string) {
      this.values.set(key, value);
    }
  },
}));

it("connects root consent and public consent changes to the native bridge", async () => {
  const choices: boolean[] = [];
  const sent = vi.fn();
  const hybrid = {
    setConsent: (value: boolean) => choices.push(value),
    observeConnectivity(callback: (online: boolean) => void) {
      callback(false);
    },
    firstDraw() {},
  };
  const loader = vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(
    class {
      constructor() {
        return hybrid;
      }
    } as never,
  );
  const { telemetry } = await import("./index");
  const { createRouter } = await import("flyck");
  const { createRootRoute, createRoute } = await import("flyck");
  const root = createRootRoute({ telemetry: { consent: false, adapters: [{ name: "test", send: sent }] } });
  const index = createRoute({ getParentRoute: () => root, path: "/" });
  const router = createRouter({ routeTree: root.addChildren([index]), initialHref: "/" });
  try {
    expect(choices).toEqual([false]);
    telemetry.setConsent(true);
    telemetry.track("offline");
    await telemetry.flush();
    expect(sent).not.toHaveBeenCalled();
    telemetry.setOnline(true);
    await telemetry.flush();
    expect(sent).toHaveBeenCalledOnce();
    telemetry.setConsent(false);
    expect(choices).toEqual([false, true, false]);
  } finally {
    router.disconnect();
    loader.mockRestore();
    const { installInstrumentation } = await import("flyck/kit");
    installInstrumentation(undefined);
  }
});

it.each(["storage", "native"])("stops JS delivery even if %s fails during revocation", async (failure) => {
  const sent = vi.fn();
  const nativeConsent = vi.fn((value: boolean) => {
    if (!value && failure === "native") throw new Error("native failure");
  });
  const client = createTelemetry(
    { adapters: [{ name: "test", send: sent }], consent: true },
    {
      getString: () => undefined,
      set: (key) => {
        if (key === "consent" && failure === "storage") throw new Error("storage failure");
      },
    },
    nativeConsent,
  );
  expect(() => client.setConsent(false)).toThrow(`${failure} failure`);
  expect(nativeConsent).toHaveBeenLastCalledWith(false);
  client.track("after revocation");
  await client.flush();
  expect(sent).not.toHaveBeenCalled();
});

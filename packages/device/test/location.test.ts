import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@flyck/permissions", () => ({
  isAllowed: (status: string) => status === "granted" || status === "limited",
  permissions: { request: async () => "granted", check: async () => "granted" },
}));

const { getCurrentPosition, LocationError, setLocationNatives, watchPosition } = await import("../location/src/index");
type NativeLocation = Parameters<typeof setLocationNatives>[0] extends infer T
  ? T extends { native?: infer N }
    ? NonNullable<N>
    : never
  : never;

const fix = (overrides: Record<string, unknown> = {}) => ({
  latitude: 18.47,
  longitude: -69.9,
  accuracy: 12,
  altitude: 30,
  timestamp: Date.now(),
  ...overrides,
});

function fakeNative(overrides: Partial<Record<keyof NativeLocation, unknown>>) {
  return new Proxy(overrides, {
    get(target, key) {
      if (key in target) return target[key as keyof typeof target];
      return () => {
        throw new Error(`unexpected native call ${String(key)}`);
      };
    },
  }) as unknown as NativeLocation;
}

afterEach(() => {
  setLocationNatives();
  vi.useRealTimers();
});

describe("getCurrentPosition", () => {
  it("returns the native fix, with missing values as null", async () => {
    const calls: unknown[] = [];
    setLocationNatives({
      native: fakeNative({ getCurrent: async (...args: unknown[]) => (calls.push(args), fix()) }),
      permission: async () => "granted",
    });
    const position = await getCurrentPosition({ accuracy: "high", timeout: 5_000 });
    expect(calls).toEqual([["high", 5_000]]);
    expect(position.coords).toMatchObject({ latitude: 18.47, longitude: -69.9, accuracy: 12, altitude: 30 });
    expect(position.coords.heading).toBeNull();
    expect(position.coords.speed).toBeNull();
    expect(position.approximate).toBe(false);
  });

  it("marks a fix approximate when only approximate location is allowed", async () => {
    setLocationNatives({ native: fakeNative({ getCurrent: async () => fix() }), permission: async () => "limited" });
    expect((await getCurrentPosition()).approximate).toBe(true);
  });

  it("rejects permission-denied without calling native", async () => {
    setLocationNatives({ native: fakeNative({}), permission: async () => "denied" });
    const error = await getCurrentPosition().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LocationError);
    expect(error).toMatchObject({ code: "permission-denied" });
  });

  it("asks for permission by default and only checks it with requestPermission false", async () => {
    const asked: boolean[] = [];
    setLocationNatives({
      native: fakeNative({ getCurrent: async () => fix() }),
      permission: async (request) => (asked.push(request), "granted"),
    });
    await getCurrentPosition();
    await getCurrentPosition({ requestPermission: false });
    expect(asked).toEqual([true, false]);
  });

  it("returns a fresh enough last known fix without a native request", async () => {
    setLocationNatives({
      native: fakeNative({ lastKnown: () => fix({ timestamp: Date.now() - 1_000 }) }),
      permission: async () => "granted",
    });
    const position = await getCurrentPosition({ maximumAge: 5_000 });
    expect(position.coords.latitude).toBe(18.47);
  });

  it("asks native when the last known fix is too old or missing", async () => {
    let requested = 0;
    setLocationNatives({
      native: fakeNative({
        lastKnown: () => fix({ timestamp: Date.now() - 60_000 }),
        getCurrent: async () => (requested++, fix({ latitude: 1 })),
      }),
      permission: async () => "granted",
    });
    expect((await getCurrentPosition({ maximumAge: 5_000 })).coords.latitude).toBe(1);
    expect(requested).toBe(1);
  });

  it("rejects with timeout when native never answers", async () => {
    vi.useFakeTimers();
    setLocationNatives({
      native: fakeNative({ getCurrent: () => new Promise(() => {}) }),
      permission: async () => "granted",
    });
    const pending = getCurrentPosition({ timeout: 1_000 }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_300);
    expect(await pending).toMatchObject({ code: "timeout" });
  });

  it("turns native failures into coded errors", async () => {
    setLocationNatives({
      native: fakeNative({
        getCurrent: async () => {
          throw new Error("HybridLocation.getCurrent(...): unavailable: Location services are turned off.");
        },
      }),
      permission: async () => "granted",
    });
    expect(await getCurrentPosition().catch((e: unknown) => e)).toMatchObject({
      code: "unavailable",
      message: "Location services are turned off.",
    });
  });

  it("reads every native error code", async () => {
    for (const [message, code] of [
      ["timeout: No position within 5 ms.", "timeout"],
      ["permission-denied: Location access is not allowed.", "permission-denied"],
    ] as const) {
      setLocationNatives({
        native: fakeNative({
          getCurrent: async () => {
            throw new Error(`HybridLocation.getCurrent(...): ${message}`);
          },
        }),
        permission: async () => "granted",
      });
      expect(await getCurrentPosition().catch((e: unknown) => e)).toMatchObject({ code });
    }
  });

  it("asks native when there is no last known fix", async () => {
    setLocationNatives({
      native: fakeNative({ lastKnown: () => undefined, getCurrent: async () => fix({ latitude: 2 }) }),
      permission: async () => "limited",
    });
    const position = await getCurrentPosition({ maximumAge: 60_000 });
    expect(position.coords.latitude).toBe(2);
    expect(position.approximate).toBe(true);
  });

  it("rejects a timeout that is not positive", async () => {
    await expect(getCurrentPosition({ timeout: 0 })).rejects.toThrow(RangeError);
    await expect(getCurrentPosition({ timeout: Number.NaN })).rejects.toThrow(RangeError);
  });

  it("rejects an unknown accuracy", async () => {
    await expect(getCurrentPosition({ accuracy: "extreme" as never })).rejects.toThrow(RangeError);
  });
});

describe("watchPosition", () => {
  it("delivers positions until removed, then clears the native watch", async () => {
    let deliver!: (position: ReturnType<typeof fix>) => void;
    const cleared: number[] = [];
    let options: unknown;
    setLocationNatives({
      native: fakeNative({
        watch: (opts: unknown, onPosition: typeof deliver) => {
          options = opts;
          deliver = onPosition;
          return 7;
        },
        clearWatch: (id: number) => cleared.push(id),
      }),
      permission: async () => "granted",
    });
    const seen: number[] = [];
    const watch = watchPosition((position) => seen.push(position.coords.latitude), {
      accuracy: "best",
      distanceInterval: 10,
      timeInterval: 2_000,
    });
    await vi.waitFor(() => expect(deliver).toBeDefined());
    expect(options).toEqual({ accuracy: "best", distanceInterval: 10, timeIntervalMs: 2_000 });
    deliver(fix({ latitude: 1 }));
    deliver(fix({ latitude: 2 }));
    watch.remove();
    deliver(fix({ latitude: 3 }));
    watch.remove();
    expect(seen).toEqual([1, 2]);
    expect(cleared).toEqual([7]);
  });

  it("never starts when removed before permission resolves", async () => {
    let grant!: (status: "granted") => void;
    let started = 0;
    setLocationNatives({
      native: fakeNative({ watch: () => (started++, 1), clearWatch: () => {} }),
      permission: () => new Promise((resolve) => (grant = resolve)),
    });
    const watch = watchPosition(() => {});
    watch.remove();
    grant("granted");
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
    expect(started).toBe(0);
  });

  it("reports a refused permission and native errors through onError", async () => {
    const errors: string[] = [];
    setLocationNatives({ native: fakeNative({}), permission: async () => "denied" });
    watchPosition(() => {}, { onError: (error) => errors.push(error.code) });
    await vi.waitFor(() => expect(errors).toEqual(["permission-denied"]));

    let fail!: (message: string) => void;
    setLocationNatives({
      native: fakeNative({
        watch: (_: unknown, __: unknown, onError: typeof fail) => ((fail = onError), 1),
        clearWatch: () => {},
      }),
      permission: async () => "granted",
    });
    watchPosition(() => {}, { onError: (error) => errors.push(error.code) });
    await vi.waitFor(() => expect(fail).toBeDefined());
    fail("unavailable: Location services are turned off.");
    expect(errors).toEqual(["permission-denied", "unavailable"]);
  });
});

describe("watchPosition failures", () => {
  it("reports a watch that fails to start through onError", async () => {
    const errors: string[] = [];
    setLocationNatives({
      native: fakeNative({
        watch: () => {
          throw new Error("unavailable: No location provider is enabled.");
        },
      }),
      permission: async () => "granted",
    });
    watchPosition(() => {}, { onError: (error) => errors.push(error.code) });
    await vi.waitFor(() => expect(errors).toEqual(["unavailable"]));
  });

  it("reports a missing native module through onError", async () => {
    const errors: string[] = [];
    setLocationNatives({ permission: async () => "granted" });
    watchPosition(() => {}, { onError: (error) => errors.push(error.message) });
    await vi.waitFor(() => expect(errors[0]).toMatch(/List "location" in the @flyck\/device\/plugin/));
  });

  it("rejects an unknown accuracy", () => {
    expect(() => watchPosition(() => {}, { accuracy: "extreme" as never })).toThrow(RangeError);
  });
});

describe("missing native module", () => {
  it("names the plugin option", async () => {
    setLocationNatives({ permission: async () => "granted" });
    await expect(getCurrentPosition()).rejects.toThrow(
      /List "location" in the @flyck\/device\/plugin "modules" option/,
    );
  });
});

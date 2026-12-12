import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { LiveActivityFields, LivePresentation, LiveSurface } from "./specs/RouterActivity.nitro";

type Listener = (id: string, surface: LiveSurface) => void;

const native = {
  available: true,
  started: [] as {
    name: string;
    stateJson: string;
    fields: LiveActivityFields;
    url?: string;
    presentation: LivePresentation;
  }[],
  updated: [] as { id: string; stateJson: string; fields: LiveActivityFields }[],
  ended: [] as string[],
  surfaces: new Map<string, LiveSurface>(),
  listener: undefined as Listener | undefined,
  listenerAdds: 0,
  promote: true,
  settingsOpened: 0,
};

const fake = {
  startLiveActivity(
    name: string,
    stateJson: string,
    fields: LiveActivityFields,
    url: string | undefined,
    presentation: LivePresentation,
  ) {
    native.started.push({ name, stateJson, fields, url, presentation });
    const id = `a${native.started.length}`;
    native.surfaces.set(id, presentation);
    return id;
  },
  updateLiveActivity(id: string, stateJson: string, fields: LiveActivityFields) {
    native.updated.push({ id, stateJson, fields });
  },
  endLiveActivity(id: string) {
    native.ended.push(id);
    native.surfaces.set(id, "none");
  },
  liveActivitySurface: (id: string) => native.surfaces.get(id) ?? "none",
  addLiveActivityListener(listener: Listener) {
    native.listener = listener;
    native.listenerAdds += 1;
    return { remove: () => {} };
  },
  canPromoteLiveActivities: () => native.promote,
  openLiveActivitySettings: () => {
    native.settingsOpened += 1;
  },
};

vi.mock("./native", () => ({ nativeActivity: () => (native.available ? fake : undefined) }));
import { createRootRoute, createRoute, createRouter } from "flyck";
import { firstLoadSettled, setSourceToken } from "flyck/kit";
import { LiveActivity, liveActivityFields } from "./liveActivity";

setSourceToken("t0ken");

beforeEach(() => {
  native.available = true;
  native.started = [];
  native.updated = [];
  native.ended = [];
  native.surfaces.clear();
  native.promote = true;
});

describe("liveActivityFields", () => {
  it("reads the typed fields and leaves other keys out", () => {
    expect(
      liveActivityFields({
        title: "Tea",
        text: "Steeping",
        short: "4 min",
        progress: 40,
        endsAt: 1000,
        icon: "ic_tea",
        eta: 4,
      }),
    ).toEqual({ title: "Tea", text: "Steeping", shortText: "4 min", progress: 40, endsAt: 1000, icon: "ic_tea" });
  });

  it("turns an endsAt Date into milliseconds and clamps progress to 0–100", () => {
    const endsAt = new Date(1_700_000_000_000);
    expect(liveActivityFields({ endsAt, progress: 140 })).toEqual({ endsAt: 1_700_000_000_000, progress: 100 });
    expect(liveActivityFields({ progress: -5 })).toEqual({ progress: 0 });
  });

  it("keeps the old leniency for title, text and numeric-string progress", () => {
    expect(liveActivityFields({ title: 42, text: true, progress: "30" })).toEqual({
      title: "42",
      text: "true",
      progress: 30,
    });
  });

  it("rejects new fields of the wrong type", () => {
    expect(() => liveActivityFields({ short: 4 })).toThrow(/"short" must be a string/);
    expect(() => liveActivityFields({ icon: {} })).toThrow(/"icon" must be a string/);
    expect(() => liveActivityFields({ endsAt: "soon" })).toThrow(/"endsAt" must be a Date/);
    expect(() => liveActivityFields({ endsAt: Number.NaN })).toThrow(/"endsAt"/);
    expect(() => liveActivityFields({ progress: "lots" })).toThrow(/"progress"/);
  });

  it("treats null as missing and a non-object state as having no fields", () => {
    expect(liveActivityFields({ title: null, short: null, endsAt: null })).toEqual({});
    expect(liveActivityFields("plain")).toEqual({});
    expect(liveActivityFields([1, 2])).toEqual({});
  });

  it("warns in development when the chip text is too long", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    liveActivityFields({ short: "6 min" });
    expect(warn).not.toHaveBeenCalled();
    liveActivityFields({ short: "arriving" });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("about 5 characters"));
    warn.mockRestore();
  });
});

describe("LiveActivity.start", () => {
  it("keeps the old call shape: island by default, JSON state, marked url", async () => {
    const root = createRootRoute({} as never);
    const order = createRoute({ getParentRoute: () => root, path: "orders/$id" } as never);
    const router = createRouter({ routeTree: root.addChildren([order]), linking: { prefixes: ["myapp://"] } } as never);
    await firstLoadSettled(router as never);
    const run = LiveActivity.start("delivery", {
      state: { title: "On its way", text: "12:40", progress: 40, eta: 6 },
      url: { to: "/orders/$id", params: { id: "9" } } as never,
    });
    expect(run.id).toBe("a1");
    expect(run.presentation).toBe("island");
    const [started] = native.started;
    expect(started!.name).toBe("delivery");
    expect(started!.presentation).toBe("island");
    expect(JSON.parse(started!.stateJson)).toEqual({ title: "On its way", text: "12:40", progress: 40, eta: 6 });
    expect(started!.fields).toEqual({ title: "On its way", text: "12:40", progress: 40 });
    expect(started!.url).toBe("myapp://orders/9?flyck-source=liveActivity.t0ken");
  });

  it("passes the notification presentation and rejects unknown ones", () => {
    LiveActivity.start("timer", { state: { title: "Tea" }, presentation: "notification" });
    expect(native.started[0]!.presentation).toBe("notification");
    expect(() => LiveActivity.start("timer", { state: {}, presentation: "chip" as never })).toThrow(
      /unknown Live Activity presentation/,
    );
    expect(native.started).toHaveLength(1);
  });

  it("sends Dates in the widget JSON as milliseconds", () => {
    LiveActivity.start("timer", { state: { endsAt: new Date(5000), nested: { at: new Date(7000) } } });
    expect(JSON.parse(native.started[0]!.stateJson)).toEqual({ endsAt: 5000, nested: { at: 7000 } });
    expect(native.started[0]!.fields.endsAt).toBe(5000);
  });

  it("validates before starting anything", () => {
    expect(() => LiveActivity.start("timer", { state: { short: 5 as never } })).toThrow();
    expect(native.started).toHaveLength(0);
  });

  it("throws without the native module", () => {
    native.available = false;
    expect(() => LiveActivity.start("timer", { state: {} })).toThrow(/native module/);
  });

  it("updates with fields and ends", () => {
    const run = LiveActivity.start("timer", { state: { title: "Tea" } });
    run.update({ title: "Tea", short: "1 min" });
    expect(native.updated).toEqual([
      { id: "a1", stateJson: '{"title":"Tea","short":"1 min"}', fields: { title: "Tea", shortText: "1 min" } },
    ]);
    expect(() => run.update({ title: "Tea", short: 1 as never })).toThrow();
    run.end();
    expect(native.ended).toEqual(["a1"]);
  });
});

describe("granted surface", () => {
  it("reads the surface from native on each access", () => {
    const run = LiveActivity.start("timer", { state: {} });
    expect(run.surface).toBe("island");
    native.surfaces.set(run.id, "notification");
    expect(run.surface).toBe("notification");
    run.end();
    expect(run.surface).toBe("none");
  });

  it("delivers surface changes to the activity's listeners only, with one native listener", () => {
    const first = LiveActivity.start("timer", { state: {} });
    const second = LiveActivity.start("timer", { state: {} });
    const seen: string[] = [];
    const stop = first.onSurfaceChange((surface) => seen.push(`first:${surface}`));
    second.onSurfaceChange((surface) => seen.push(`second:${surface}`));
    const adds = native.listenerAdds;
    expect(adds).toBeGreaterThan(0);
    native.listener!(first.id, "none");
    native.listener!(second.id, "notification");
    stop();
    native.listener!(first.id, "island");
    expect(seen).toEqual(["first:none", "second:notification"]);
    expect(native.listenerAdds).toBe(adds);
  });
});

describe("promotion helpers", () => {
  it("canPromote reports native, and false without the module", () => {
    expect(LiveActivity.canPromote()).toBe(true);
    native.promote = false;
    expect(LiveActivity.canPromote()).toBe(false);
    native.available = false;
    expect(LiveActivity.canPromote()).toBe(false);
  });

  it("openPromotionSettings opens native settings", () => {
    LiveActivity.openPromotionSettings();
    expect(native.settingsOpened).toBe(1);
  });
});

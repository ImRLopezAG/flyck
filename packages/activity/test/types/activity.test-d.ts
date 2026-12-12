import "./router";
import { describe, expectTypeOf, test } from "vite-plus/test";
import { LiveActivity, setShortcuts, useUserActivity, widgetUrl, type LiveSurface } from "../../src/index";

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("activity targets", () => {
  test("a $id shortcut without params fails to type-check, and with params passes", () => {
    // @ts-expect-error params are required for /notes/$id
    setShortcuts([{ id: "note", title: "Note", to: "/notes/$id" }]);
    setShortcuts([
      { id: "note", title: "Note", to: "/notes/$id", params: { id: "42" } },
      { id: "notes", title: "Notes", to: "/notes" },
    ]);
  });

  test("an unknown shortcut target fails to type-check", () => {
    // @ts-expect-error /nope is not a route
    setShortcuts([{ id: "nope", title: "Nope", to: "/nope" }]);
  });

  test("useUserActivity types its target like a link", () => {
    useUserActivity({ title: "Note", to: "/notes/$id", params: { id: "1" } });
    // @ts-expect-error params are required for /notes/$id
    useUserActivity({ title: "Note", to: "/notes/$id" });
  });
});

describe("widget targets", () => {
  test("widgetUrl type-checks a $id target with params and fails with a wrong param", () => {
    widgetUrl({ to: "/notes/$id", params: { id: "42" } });
    // @ts-expect-error `noteId` is not a param of /notes/$id
    widgetUrl({ to: "/notes/$id", params: { noteId: "42" } });
  });
});

describe("Live Activities", () => {
  test("an existing start call with a custom state and a typed url still type-checks", () => {
    const run = LiveActivity.start("delivery", {
      state: { title: "On its way", text: "12:40", progress: 40, eta: 6 },
      url: { to: "/notes/$id", params: { id: "9" } },
    });
    run.update({ title: "Nearby", text: "2 min", progress: 90, eta: 2 });
    run.end();
  });

  test("the typed fields, the presentation and the granted surface are typed", () => {
    const run = LiveActivity.start("timer", {
      state: { title: "Tea", short: "4 min", endsAt: new Date(), icon: "ic_tea" },
      presentation: "notification",
    });
    expectTypeOf(run.surface).toEqualTypeOf<LiveSurface>();
    expectTypeOf(run.presentation).toEqualTypeOf<"island" | "notification">();
    expectTypeOf(LiveActivity.canPromote()).toEqualTypeOf<boolean>();
    // @ts-expect-error short is text
    LiveActivity.start("timer", { state: { short: 4 } });
    // @ts-expect-error endsAt is a Date or milliseconds
    LiveActivity.start("timer", { state: { endsAt: "soon" } });
    // @ts-expect-error there is no "chip" presentation
    LiveActivity.start("timer", { state: {}, presentation: "chip" });
  });
});

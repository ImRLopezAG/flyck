import "./router";
import { describe, test } from "vite-plus/test";
import { setShortcuts, useUserActivity, widgetUrl } from "../../src/index";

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

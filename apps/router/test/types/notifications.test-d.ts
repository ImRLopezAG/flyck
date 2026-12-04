import { describe, expectTypeOf, test } from "vite-plus/test";
import { requestPermission, schedule, type NotificationPermission } from "../../src/notifications/index";

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("notification targets", () => {
  test("a $id target without params fails to type-check, and with params passes", () => {
    // @ts-expect-error params are required for /notes/$id
    void schedule({ title: "Note", to: "/notes/$id", trigger: { seconds: 5 } });
    void schedule({ title: "Note", to: "/notes/$id", params: { id: "42" }, trigger: { seconds: 5 } });
    void schedule({ title: "Notes", to: "/notes" });
  });

  test("an unknown target or a wrong param fails to type-check", () => {
    // @ts-expect-error /nope is not a route
    void schedule({ title: "Nope", to: "/nope" });
    // @ts-expect-error `noteId` is not a param of /notes/$id
    void schedule({ title: "Note", to: "/notes/$id", params: { noteId: "42" } });
  });

  test("triggers are one of at, seconds or a daily repeat", () => {
    void schedule({ title: "At", trigger: { at: new Date() } });
    void schedule({ title: "Daily", trigger: { repeat: "daily", hour: 8 } });
    // @ts-expect-error only daily repeats exist
    void schedule({ title: "Weekly", trigger: { repeat: "weekly", hour: 8 } });
  });

  test("permission resolves to granted, denied or provisional", () => {
    expectTypeOf(requestPermission()).resolves.toEqualTypeOf<NotificationPermission>();
    expectTypeOf<NotificationPermission>().toEqualTypeOf<"granted" | "denied" | "provisional">();
  });
});

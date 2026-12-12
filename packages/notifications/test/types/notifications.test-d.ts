import "./router";
import { describe, expectTypeOf, test } from "vite-plus/test";
import { requestPermission, schedule, type NotificationPermission } from "../../src/index";
// notifications-routing — begin
import { createFileRoute, createRootRoute } from "flyck";
// notifications-routing — end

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

  test("a conversation gives the title, which a plain notification needs", () => {
    void schedule({
      to: "/notes/$id",
      params: { id: "42" },
      conversation: { id: "42", messages: [{ text: "Hi", sender: { id: "maya", name: "Maya" } }] },
    });
    void schedule({ conversation: { id: "42", messages: [{ text: "Sent", sender: "me" }] } });
    // @ts-expect-error a plain notification needs a title
    void schedule({ body: "No title" });
    // @ts-expect-error a sender is a person or "me"
    void schedule({ conversation: { id: "42", messages: [{ text: "Hi", sender: "maya" }] } });
  });

  test("permission resolves to granted, denied or provisional", () => {
    expectTypeOf(requestPermission()).resolves.toEqualTypeOf<NotificationPermission>();
    expectTypeOf<NotificationPermission>().toEqualTypeOf<"granted" | "denied" | "provisional">();
  });
});

// notifications-routing — begin
// screen-options.test-d.ts declares the file route /_tabs/notes/$id.
describe("the notification route option", () => {
  test("foreground gets the route's typed params and returns banner or none", () => {
    createFileRoute("/_tabs/notes/$id")({
      notification: {
        foreground: ({ data, params }) => {
          expectTypeOf(params.id).toEqualTypeOf<string>();
          return data.noteId === params.id ? "none" : "banner";
        },
        onAction: ({ action, text, params }) => {
          expectTypeOf(action).toEqualTypeOf<string>();
          expectTypeOf(text).toEqualTypeOf<string | undefined>();
          expectTypeOf(params.id).toEqualTypeOf<string>();
        },
      },
    });
  });

  test("an unknown presentation or a param the route lacks fails to type-check", () => {
    // @ts-expect-error only banner, toast and none
    createFileRoute("/_tabs/notes/$id")({ notification: { foreground: () => "alert" } });
    createFileRoute("/_tabs/notes/$id")({
      notification: {
        // @ts-expect-error /_tabs/notes/$id has no `chatId` param
        foreground: ({ params }) => (params.chatId === "1" ? "none" : "banner"),
      },
    });
  });

  test("__root sets the default", () => {
    createRootRoute({ notification: { foreground: () => "none" } });
  });
});
// notifications-routing — end

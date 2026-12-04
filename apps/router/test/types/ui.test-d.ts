import { describe, test } from "vite-plus/test";
import { Button, ContextMenu, IconButton, Menu } from "../../src/ui/index";

// The registered router (route-api.test-d.ts) has /notes and /notes/$id.
describe("control targets", () => {
  test("a Button to /notes/$id without params fails to type-check, and with params passes", () => {
    // @ts-expect-error params are required for /notes/$id
    void Button({ title: "Note", to: "/notes/$id" });
    void Button({ title: "Note", to: "/notes/$id", params: { id: "42" } });
    void Button({ title: "Notes", to: "/notes" });
    void Button({ title: "Plain", onPress: () => {} });
  });

  test("an unknown target or a wrong param fails to type-check", () => {
    // @ts-expect-error /nope is not a route
    void Button({ title: "Nope", to: "/nope" });
    // @ts-expect-error `noteId` is not a param of /notes/$id
    void IconButton({ icon: "plus", to: "/notes/$id", params: { noteId: "1" } });
  });

  test("menu items are typed one by one", () => {
    void Menu({
      title: "More",
      items: [
        { title: "Note", to: "/notes/$id", params: { id: "1" } },
        { title: "Notes", to: "/notes" },
        { title: "Share", onPress: () => {} },
      ],
    });
    // @ts-expect-error params are required for /notes/$id
    void Menu({ title: "More", items: [{ title: "Note", to: "/notes/$id" }] });
    // @ts-expect-error params are required for /notes/$id
    void ContextMenu({ items: [{ title: "Note", to: "/notes/$id" }] });
  });

  test("platform options take each platform's own variants", () => {
    void Button({ title: "Save", ios: { variant: "glass" }, android: { variant: "tonal" } });
    // @ts-expect-error `tonal` is an Android variant
    void Button({ title: "Save", ios: { variant: "tonal" } });
  });
});

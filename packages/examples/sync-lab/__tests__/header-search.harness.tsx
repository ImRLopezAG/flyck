import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { headerSearchState } from "nitro-ui-navigation";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { renderRouter } from "@flyck/testing";

// The native header search bar, read back from UISearchController and the Material search field.
// Typing, the debounce and hideWhenScrolling run on the simulator and emulator, since the harness
// cannot type or scroll.

function tree() {
  const root = createRootRoute();
  const notes = createRoute({
    getParentRoute: () => root,
    path: "/notes",
    validateSearch: (search: Record<string, unknown>) => ({
      q: search.q as string | undefined,
      in: search.in as string | undefined,
    }),
    screen: {
      title: "Notes",
      headerSearch: {
        param: "q",
        placeholder: "Search notes",
        scopes: {
          param: "in",
          items: [
            { value: "title", title: "Title" },
            { value: "body", title: "Body" },
          ],
        },
      },
    },
    component: () => <Text>notes</Text>,
  } as never);
  const plain = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>home</Text> });
  return root.addChildren([plain, notes]);
}

describe("header search", () => {
  it("myapp://notes?q=milk opens with the query and scope filled in", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/" });
    await rendered.openUrl("/notes?q=milk&in=body");
    await waitFor(() => expect(headerSearchState().shown).toBe(true), { timeout: 5000 });
    const state = headerSearchState();
    expect(state.text).toBe("milk");
    expect(state.placeholder).toBe("Search notes");
    // A scope bar on iOS, filter chips on Android.
    expect(state.scopes).toEqual(["Title", "Body"]);
    expect(state.scopeIndex).toBe(1);
    rendered.expectInSync();
  });

  it("a search param change from the router fills the field", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/notes" });
    await waitFor(() => expect(headerSearchState().shown).toBe(true), { timeout: 5000 });
    expect(headerSearchState().text).toBe("");
    await rendered.router.navigate({ to: "/notes", search: { q: "eggs" }, replace: true } as never);
    await rendered.settle();
    await waitFor(() => expect(headerSearchState().text).toBe("eggs"), { timeout: 3000 });
  });

  it("a screen without headerSearch shows no search bar", async () => {
    const rendered = await renderRouter({ routeTree: tree(), initialUrl: "/notes" });
    await waitFor(() => expect(headerSearchState().shown).toBe(true), { timeout: 5000 });
    await rendered.router.navigate({ to: "/" } as never);
    await rendered.settle();
    await waitFor(() => expect(headerSearchState().shown).toBe(false), { timeout: 3000 });
  });
});

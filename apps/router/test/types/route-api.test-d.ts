import { describe, expectTypeOf, test } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRootRoute, createRoute, createRouter, Link, useNavigate, type LinkProps } from "../../src/index";

const root = createRootRoute();
const notes = createRoute({ getParentRoute: () => root, path: "notes" });
const note = createRoute({ getParentRoute: () => root, path: "notes/$id" });
const routeTree = root.addChildren([notes, note]);
const router = createRouter({ routeTree });
type AppRouter = typeof router;

describe("typed links", () => {
  test("a $id target without params fails to type-check", () => {
    // @ts-expect-error params are required for /notes/$id
    const props: LinkProps<AppRouter, string, "/notes/$id"> = { to: "/notes/$id" };
    void props;
  });

  test("a $id target with params type-checks", () => {
    const props: LinkProps<AppRouter, string, "/notes/$id"> = { to: "/notes/$id", params: { id: "42" } };
    expectTypeOf(props.params).not.toBeUndefined();
    void Link;
  });

  test("an unknown target fails to type-check", () => {
    // @ts-expect-error /nope is not a route
    const props: LinkProps<AppRouter, string, "/nope"> = { to: "/nope" };
    void props;
  });
});

declare module "../../src/index" {
  interface Register {
    router: AppRouter;
  }
}

describe("Register", () => {
  test("a registered router types useNavigate targets", () => {
    const navigate = useNavigate();
    void navigate({ to: "/notes/$id", params: { id: "1" } });
    // @ts-expect-error not a registered route
    void navigate({ to: "/missing" });
  });

  test("the package does not depend on @tanstack/react-router", () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "../../package.json"), "utf8"));
    expectTypeOf(manifest).toBeAny();
    const all = { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies };
    if ("@tanstack/react-router" in all) throw new Error("depends on @tanstack/react-router");
  });
});

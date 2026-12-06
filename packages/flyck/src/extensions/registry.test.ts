import { describe, expect, it } from "vite-plus/test";
import { createExtensionRegistry } from "./registry";

describe("extension registry", () => {
  it("rejects option collisions atomically, naming both owners", () => {
    const registry = createExtensionRegistry();
    registry.define({ name: "@flyck/first", routeOptions: ["notification"] });
    expect(() => registry.define({ name: "@flyck/second", routeOptions: ["other", "notification"] })).toThrow(
      /notification.*@flyck\/first.*@flyck\/second/,
    );
    expect(registry.extensions().map((extension) => extension.name)).toEqual(["@flyck/first"]);
    registry.define({ name: "@flyck/third", routeOptions: ["other"] });
  });

  it("fails closed for declared route and root options until their owner registers", () => {
    const registry = createExtensionRegistry();
    registry.declare({ name: "@flyck/auth", routeOptions: ["biometric"], rootOptions: ["auth"] });
    expect(() => registry.assertOptions({ biometric: true }, "route")).toThrow(/biometric.*flyck add auth/);
    expect(() => registry.assertOptions({ auth: {} }, "root")).toThrow(/auth.*flyck add auth/);
    registry.define({ name: "@flyck/auth", routeOptions: ["biometric"], rootOptions: ["auth"] });
    expect(() => registry.assertOptions({ biometric: true }, "route")).not.toThrow();
  });

  it("rejects root-option and Register-key collisions", () => {
    const registry = createExtensionRegistry();
    registry.define({ name: "first", rootOptions: ["auth"], registerKeys: ["session"] });
    expect(() => registry.define({ name: "second", rootOptions: ["auth"] })).toThrow(/auth.*first.*second/);
    expect(() => registry.define({ name: "second", registerKeys: ["session"] })).toThrow(/session.*first.*second/);
  });

  it("connects once and disconnects each contribution once", () => {
    const registry = createExtensionRegistry();
    let connections = 0;
    let stops = 0;
    registry.define({
      name: "example",
      connect: () => {
        connections++;
        return () => {
          stops++;
        };
      },
    });
    const router = {} as never;
    const stop = registry.connect(router, {});
    expect(registry.connect(router, {})).toBe(stop);
    expect(connections).toBe(1);
    stop();
    stop();
    expect(stops).toBe(1);
  });
});

import { test } from "vite-plus/test";
import { createRootRoute } from "../../src/index";
test("permission options require the permissions package types", () => {
  // @ts-expect-error the optional permissions package is absent
  createRootRoute({ permissions: ["camera"] });
});

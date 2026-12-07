import { test } from "vite-plus/test";
import { createRootRoute } from "../../src/index";

test("auth options and context require the auth package types", () => {
  // @ts-expect-error the optional auth package is absent
  createRootRoute({ auth: {} });
  // @ts-expect-error the optional auth package is absent
  createRootRoute({ biometric: true });
  createRootRoute({
    loader: ({ context }) => {
      // @ts-expect-error no auth package contributes context.auth
      return context.auth;
    },
  });
});

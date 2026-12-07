import { expect, test } from "vite-plus/test";
import { assertMinimalLockfile } from "./minimal-app-check";

test("rejects each feature dependency and patches in a minimal app's lockfile", () => {
  for (const name of [
    "@sentry/core",
    "drizzle-orm",
    "@tanstack/db",
    "use-intl",
    "gettext-parser",
    "@oslojs/crypto",
    "@tanstack/react-form",
  ]) {
    expect(() => assertMinimalLockfile(`{"${name}": ["${name}@1.0.0"]}`)).toThrow(name);
  }
  expect(() => assertMinimalLockfile('{"patchedDependencies": {}}')).toThrow(/patch/);
  expect(() => assertMinimalLockfile('{"flyck": "file:/tmp/flyck.tgz", "nitro-ui-core": "0.4.0"}')).not.toThrow();
});

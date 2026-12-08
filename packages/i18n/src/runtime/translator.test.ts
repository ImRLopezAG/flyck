import { afterEach, expect, test, vi } from "vite-plus/test";
import { createSourceTranslator } from "./translator";

const globals = globalThis as { __DEV__?: boolean };
afterEach(() => {
  delete globals.__DEV__;
  vi.restoreAllMocks();
});

test("an untranslated message warns once in development and formats with the source locale", () => {
  globals.__DEV__ = true;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const t = createSourceTranslator("ru", { sourceLocale: "en" }, {});
  const message = "{count, plural, one {# item} other {# items}}";
  expect(t(message, { count: 21 })).toBe("21 items");
  expect(t(message, { count: 1 })).toBe("1 item");
  expect(t(message, { count: 2 })).toBe("2 items");
  expect(warn).toHaveBeenCalledTimes(1);
});

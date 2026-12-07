import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

const read = (path: string) => readFileSync(join(import.meta.dirname, path), "utf8");

/** The body of the top-level `func topViewController()`, from its signature to its closing brace. */
function topViewController(source: string): string {
  const body = source.match(/^func topViewController\(\) -> UIViewController\? \{\n[\s\S]*?^\}$/m);
  if (body === null) throw new Error("no top-level func topViewController() found");
  return body[0];
}

// flyck's accessibility and the share sheet each find the presenter; neither Swift module imports the other.
test("share's iOS presenter lookup stays the same as flyck's", () => {
  const share = topViewController(read("../ios/TopViewController.swift"));
  const flyck = topViewController(read("../../flyck/ios/HybridRouterAccessibility.swift"));
  expect(share).toBe(flyck);
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const iosDir = join(import.meta.dirname, "../../ios");

function swiftFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return swiftFiles(path);
    return entry.name.endsWith(".swift") ? [path] : [];
  });
}

describe("router Swift sources", () => {
  it("import NitroUIRenderer wherever UIErrorHandler is used", () => {
    const missing = swiftFiles(iosDir).filter((file) => {
      const source = readFileSync(file, "utf8");
      return source.includes("UIErrorHandler") && !/import NitroUIRenderer\b/.test(source);
    });
    expect(missing).toEqual([]);
  });
});

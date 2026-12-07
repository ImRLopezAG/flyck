import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { assertStockTurso } from "./stock-turso-check";

function sdk(source: string) {
  const root = mkdtempSync(join(tmpdir(), "stock-turso-test-"));
  const dir = join(root, "lib/module/internal");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ version: "0.8.4" }));
  writeFileSync(join(dir, "ioProcessor.js"), source);
  return root;
}

test("accepts only the stock 0.8.4 SDK, without the workspace's HTTP hook", () => {
  const stock = sdk("export function setFileSystemImpl() {}\nresponse = await fetch(fullUrl, options);\n");
  const patched = sdk("export function setHttpImpl(implementation) {}\n");
  try {
    expect(() => assertStockTurso(stock)).not.toThrow();
    expect(() => assertStockTurso(patched)).toThrow(/patched/);
  } finally {
    rmSync(stock, { recursive: true, force: true });
    rmSync(patched, { recursive: true, force: true });
  }
});

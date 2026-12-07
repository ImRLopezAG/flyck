import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url).pathname, "utf8");

test("iOS retains the existing keychain services after extraction", () => {
  expect(source("ios/HybridAuthNative.swift")).toContain('static let service = "flyck.secure"');
  const biometrics = source("ios/Biometrics.swift");
  expect(biometrics).toContain('static let service = "flyck.secure.protected"');
  expect(biometrics).toContain('static let markers = "flyck.secure.protected-marker"');
});

test("Android retains the existing preferences and keystore aliases after extraction", () => {
  const directory = "android/src/main/java/com/margelo/nitro/flyck_auth";
  const secure = source(`${directory}/HybridAuthNative.kt`);
  expect(secure).toContain('private const val ALIAS = "flyck.secure"');
  expect(secure).toContain('private const val PREFERENCES = "flyck.secure"');
  const biometrics = source(`${directory}/Biometrics.kt`);
  expect(biometrics).toContain('private const val PREFERENCES = "flyck.secure.protected"');
  expect(biometrics).toContain('private fun alias(name: String) = "flyck.protected.$name"');
});

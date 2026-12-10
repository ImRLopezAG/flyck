import { fileURLToPath, URL } from "node:url";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generated } from "./index";
import { runSetup } from "flyck/cli-kit";
import { expect, it } from "vite-plus/test";
import { telemetryPrivacy, withSentryPackage } from "./telemetry";
import { parseTelemetryOptions, resolveSentryDsn } from "../plugin/telemetry";
it("adds the native SDK only to the app target and is idempotent", () => {
  const source = readFileSync(
    fileURLToPath(
      new URL("../../../../packages/examples/chat-bench/ios/NitroUI.xcodeproj/project.pbxproj", import.meta.url),
    ),
    "utf8",
  );
  const next = withSentryPackage(source);
  expect(next).toContain("sentry-cocoa.git");
  expect(next).toContain("version = 8.55.0");
  expect(withSentryPackage(next)).toBe(next);
});
it("merges privacy types idempotently without replacing app declarations", () => {
  const options = { native: { sentry: { dsn: "https://key@example.com/1" } }, posthog: true };
  const initial = { NSPrivacyTracking: true, NSPrivacyCollectedDataTypes: [{ NSPrivacyCollectedDataType: "custom" }] };
  const result = telemetryPrivacy(initial, options);
  expect(telemetryPrivacy(result, options)).toEqual(result);
  expect(result.NSPrivacyTracking).toBe(true);
  expect(result.NSPrivacyCollectedDataTypes).toHaveLength(6);
});
it("rejects a missing native DSN without disclosing other environment values", () => {
  expect(() =>
    resolveSentryDsn(parseTelemetryOptions({ native: { sentry: { dsn: { env: "NITRO_TEST_MISSING_SENTRY_DSN" } } } })),
  ).toThrow("NITRO_TEST_MISSING_SENTRY_DSN");
});

it("writes native SDK configuration and privacy files idempotently from app.json", async () => {
  const { planTelemetry } = await import("./telemetry");
  const { applySplash } = await import("flyck/cli-kit");
  const root = mkdtempSync(join(tmpdir(), "telemetry-setup-"));
  try {
    cpSync(join(import.meta.dirname, "__fixtures__/template"), root, { recursive: true });
    const project = join(root, "ios/App.xcodeproj");
    mkdirSync(project, { recursive: true });
    writeFileSync(
      join(project, "project.pbxproj"),
      readFileSync(
        fileURLToPath(
          new URL("../../../../packages/examples/chat-bench/ios/NitroUI.xcodeproj/project.pbxproj", import.meta.url),
        ),
        "utf8",
      ),
    );
    mkdirSync(join(root, "android/app"), { recursive: true });
    writeFileSync(join(root, "android/app/build.gradle.kts"), "plugins {}\n");
    writeFileSync(
      join(root, "app.json"),
      JSON.stringify({
        bundler: {
          plugins: [
            [
              "@flyck/telemetry/plugin",
              { native: { sentry: { dsn: "https://test@example.com/1", release: "test@1" } }, posthog: true },
            ],
          ],
        },
      }),
    );
    const plan = planTelemetry(root);
    applySplash(root, plan.outputs);
    expect(plan.notes.join("\n")).toContain("Android Data safety checklist");
    expect(readFileSync(join(root, "android/app/build.gradle.kts"), "utf8")).toContain("sentry-android:7.22.6");
    expect(readFileSync(join(root, "ios/App/Info.plist"), "utf8")).toContain("test@1");
    const manifest = readFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
    expect(manifest).toContain("com.margelo.nitro.flyck_telemetry.TelemetryInitProvider");
    expect(manifest).toContain('android:exported="false"');
    expect(manifest.match(/TelemetryInitProvider/g)).toHaveLength(1);
    expect(applySplash(root, planTelemetry(root).outputs)).toEqual([]);
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "test-app", dependencies: {} }));
    runSetup(root, {} as never, [{ name: "@flyck/telemetry", module: { generated } }]);
    runSetup(root, {} as never, []);
    expect(readFileSync(join(root, "android/app/src/main/AndroidManifest.xml"), "utf8")).not.toContain(
      "TelemetryInitProvider",
    );
    expect(readFileSync(join(root, "android/app/build.gradle.kts"), "utf8")).not.toContain("sentry-android");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("adds analytics purposes to an existing user ID declaration without losing app purposes", () => {
  const initial = {
    NSPrivacyCollectedDataTypes: [
      {
        NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeUserID",
        NSPrivacyCollectedDataTypeTracking: true,
        NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
      },
    ],
  };
  const result = telemetryPrivacy(initial, { posthog: true });
  const identity = result.NSPrivacyCollectedDataTypes.find(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      "NSPrivacyCollectedDataType" in item &&
      item.NSPrivacyCollectedDataType === "NSPrivacyCollectedDataTypeUserID",
  );
  expect(identity).toMatchObject({
    NSPrivacyCollectedDataTypeTracking: true,
    NSPrivacyCollectedDataTypePurposes: [
      "NSPrivacyCollectedDataTypePurposeAppFunctionality",
      "NSPrivacyCollectedDataTypePurposeAnalytics",
    ],
  });
  expect(telemetryPrivacy(result, { posthog: true })).toEqual(result);
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_camera");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_camera");
const read = (path: string) => readFileSync(path, "utf8");

describe("camera native sources", () => {
  it("give every Kotlin hybrid with a generated constructor a companion implementing Spec.Companion", () => {
    const kotlin = readdirSync(kotlinDir)
      .filter((file) => file.endsWith(".kt"))
      .map((file) => read(join(kotlinDir, file)))
      .join("\n");
    const broken = readdirSync(specDir)
      .filter((file) => /^Hybrid\w+Spec\.kt$/.test(file) && read(join(specDir, file)).includes("fun constructor()"))
      .map((file) => file.replace("Spec.kt", ""))
      .filter((name) => !kotlin.includes(`companion object : ${name}Spec.Companion`));
    expect(broken).toEqual([]);
  });

  it("never prompt for camera access themselves; @flyck/permissions does", () => {
    const swift = read(join(root, "ios/HybridFlyckCameraView.swift"));
    const kotlin = read(join(kotlinDir, "HybridFlyckCameraView.kt"));
    expect(swift).toContain("authorizationStatus(for: .video)");
    expect(swift).not.toContain("requestAccess");
    expect(kotlin).toContain("checkSelfPermission");
    expect(kotlin).not.toContain("requestPermissions");
  });
});

it("guards scanner presentation and keeps OCR independent of camera access", () => {
  const swift = read(join(root, "ios/Documents.swift"));
  const kotlin = read(join(kotlinDir, "Documents.kt"));
  expect(swift).toContain("VNDocumentCameraViewController.isSupported");
  expect(swift).toContain("authorizationStatus(for: .video)");
  expect(swift).not.toContain("requestAccess");
  expect(kotlin).toContain("checkSelfPermission");
  expect(kotlin).not.toContain("requestPermissions");
  expect(kotlin).toContain("launcher?.unregister()");
  expect(kotlin).toContain("recognizer.close()");
  expect(kotlin.slice(0, kotlin.indexOf("private val scanning"))).not.toContain("checkSelfPermission");
  expect(read(join(root, "ios/HybridFlyckCamera.swift"))).toContain("VNRecognizeTextRequest()");
});

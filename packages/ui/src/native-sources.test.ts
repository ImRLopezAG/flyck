import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_ui");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_ui");
const read = (path: string) => readFileSync(path, "utf8");

describe("ui native sources", () => {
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

  it("don't measure Android button groups again after each layout, which would never settle", () => {
    // MaterialButtonGroup's onMeasure resets its buttons' layout params, which requests a layout.
    // Measured inside every layout pass, a segmented control laid out again on every frame.
    const hosted = (file: string, view: string) =>
      read(join(kotlinDir, file)).match(new RegExp(`hosted\\.host\\(${view}[^)]*\\)`))?.[0];
    expect(hosted("HybridControls.kt", "group")).toBe("hosted.host(group, remeasureAfterLayout = false)");
    expect(hosted("HybridAndroidControls.kt", "split")).toBe("hosted.host(split, remeasureAfterLayout = false)");
    const content = read(join(kotlinDir, "HostedContent.kt"));
    expect(content.indexOf("if (!remeasureAfterLayout) return")).toBeLessThan(
      content.indexOf("addOnLayoutChangeListener"),
    );
  });

  it("cover a toast's window under the Android app switcher, as the core covers its sheets", () => {
    expect(read(join(kotlinDir, "HybridToastOverlay.kt"))).toContain("PrivacyShield.raiseSwitcherCover()");
  });

  it("build every Android control from the app's palette, not stock Material 3", () => {
    for (const file of [
      "HybridControls.kt",
      "HybridSharedControls.kt",
      "HybridAndroidControls.kt",
      "HybridIconPager.kt",
    ]) {
      expect(read(join(kotlinDir, file))).not.toContain("Theme_Material3_DayNight");
    }
  });

  it("restyle Android buttons and segmented controls that move into an activity with another colour scheme", () => {
    const source = read(join(kotlinDir, "HybridControls.kt"));
    const button = source.slice(source.indexOf("class HybridControlButton"), source.indexOf("internal fun themeTint"));
    const segmented = source.slice(source.indexOf("class HybridControlSegmented"));
    expect(button).toContain("onSchemeChange(button)");
    expect(segmented).toContain("onSchemeChange(group)");
    // Colours come from the scheme the control shows now, not the theme it was built with.
    expect(source.slice(source.indexOf("private fun applyVariant"))).toContain("currentMaterial(button)");
    expect(segmented).toContain("currentMaterial(group)");
  });

  it("give Android buttons Material's disabled colours and a ripple per style, and destructive ones the error roles", () => {
    const source = read(join(kotlinDir, "HybridControls.kt"));
    const variant = source.slice(source.indexOf("private fun applyVariant"));
    expect(variant).toContain("-android.R.attr.state_enabled");
    expect(variant).toContain("withAlpha(onSurface, 0.12f)");
    expect(variant).toContain("withAlpha(onSurface, 0.38f)");
    expect(variant).toContain("button.rippleColor");
    expect(variant).toContain("colorOnError");
    expect(variant).not.toContain("ColorStateList.valueOf(accent)");
  });

  it("use Material's date and time pickers and show an action sheet as a bottom sheet", () => {
    const source = read(join(kotlinDir, "HybridSharedControls.kt"));
    expect(source).toContain("MaterialDatePicker.Builder.datePicker()");
    expect(source).toContain("MaterialTimePicker.Builder()");
    expect(source).not.toContain("DatePickerDialog(");
    const dialogs = source.slice(source.indexOf("class HybridControlDialogs"));
    expect(dialogs).toContain("showActionSheet(");
    expect(dialogs).toContain("BottomSheetDragHandleView");
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck");
const read = (path: string) => readFileSync(path, "utf8");
const kotlinFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? kotlinFiles(join(dir, entry.name))
      : entry.name.endsWith(".kt")
        ? [join(dir, entry.name)]
        : [],
  );

describe("router native sources", () => {
  it("give every Kotlin hybrid with a generated constructor a companion implementing Spec.Companion", () => {
    const kotlin = kotlinFiles(kotlinDir).map(read).join("\n");
    const broken = readdirSync(specDir)
      .filter((file) => /^Hybrid\w+Spec\.kt$/.test(file) && read(join(specDir, file)).includes("fun constructor()"))
      .map((file) => file.replace("Spec.kt", ""))
      .filter((name) => !kotlin.includes(`companion object : ${name}Spec.Companion`));
    expect(broken).toEqual([]);
  });

  it("deliver iOS network changes through the runtime dispatcher, not callSync", () => {
    const source = read(join(root, "ios/HybridNetworkMonitor.swift"));
    expect(source).not.toContain("callSync");
    expect(source).toContain("listener.callAndForget(info)");
  });

  it("start Android network monitoring from the headless app context and seed it from the active network", () => {
    const source = read(join(kotlinDir, "HybridNetworkMonitor.kt"));
    expect(source).not.toContain("AndroidHost.context");
    expect(source).toContain("AppContext.value");
    expect(source).toContain("manager.activeNetwork");
    // `started` flips only after the callback registered, so a failed start is retried.
    const start = source.slice(source.indexOf("fun start()"), source.indexOf("fun state()"));
    expect(start.indexOf("started = true")).toBeGreaterThan(start.indexOf("registerDefaultNetworkCallback"));
  });

  it("replace an iOS download destination only after a 2xx response, atomically", () => {
    const source = read(join(root, "ios/HybridTransfers.swift"));
    const finish = source.slice(source.indexOf("didFinishDownloadingTo"), source.indexOf("didCompleteWithError"));
    expect(finish).not.toContain("removeItem");
    expect(finish.indexOf("(200..<300).contains(status)")).toBeGreaterThan(-1);
    expect(finish.indexOf("(200..<300).contains(status)")).toBeLessThan(finish.indexOf("Self.place("));
    expect(source).toContain("replaceItemAt(destination, withItemAt: location)");
  });

  it("hold and reactivate the process runtime for each Android silent push, releasing it when the push ends", () => {
    const source = read(join(kotlinDir, "SilentPushes.kt"));
    const receive = source.slice(source.indexOf("fun receive("));
    // A runtime paused by a finished Activity queues callbacks, so the push needs it active.
    expect(receive).toContain("NitroRuntimeHost.retain()");
    expect(receive).toContain("setActive(true)");
    expect(receive).toContain("NitroRuntimeHost.release()");
  });

  it("run Android silent pushes only for data-only messages", () => {
    const source = read(join(kotlinDir, "FlyckPush.kt"));
    const silent = source.slice(source.indexOf("notifications-silent — begin"));
    expect(silent).toMatch(/if \(title == null && body == null\)\s+SilentPushes\.receive/);
  });

  it("report iOS limited Contacts access as limited through the availability-guarded status", () => {
    const source = read(join(root, "ios/HybridPermissions.swift"));
    const contacts = source.slice(
      source.indexOf("CNContactStore.authorizationStatus"),
      source.indexOf("case .location:", source.indexOf("CNContactStore.authorizationStatus")),
    );
    expect(contacts).not.toContain("rawValue == 3");
    expect(contacts).toMatch(/#available\(iOS 18\.0, \*\)[\s\S]*== \.limited/);
  });

  it("let a finishing Activity release only its window, never the process runtime", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.4.0.patch"));
    const session = patch.slice(patch.indexOf("runtime/NitroSession.kt"));
    expect(session).toContain("+  override fun onCleared() = detach()");
    const detach = session.slice(session.indexOf("+  fun detach()"), session.indexOf("onCleared"));
    expect(detach).not.toContain("NitroRuntimeHost.close()");
  });

  it("keep UIKit's back swipe when a stack's delegate can fade its transitions", () => {
    const patch = read(join(root, "../../patches/nitro-ui-navigation@0.4.0.patch"));
    const delegate = patch.slice(patch.indexOf("NitroUINavigation/NavigationControllerDelegate.swift"));
    // A navigation delegate that has the animator method turns off the back swipe, even when it returns nil.
    expect(delegate).toContain("animationControllerFor operation:");
    expect(delegate).toContain("override func responds(to aSelector: Selector!) -> Bool");
    expect(delegate).toContain(
      "if aSelector == Self.animatorSelector { return UIAccessibility.isReduceMotionEnabled }",
    );
    // UIKit reads the delegate's methods when it is set, so it is set again when Reduce Motion changes.
    expect(delegate).toContain("UIAccessibility.reduceMotionStatusDidChangeNotification");
    // Every navigation controller gets the delegate through attach, which keeps it up to date.
    expect(patch).toContain("+    delegate.attach(to: navigationController)");
    expect(patch).toContain("+      column.delegate.attach(to: column.navigation)");
    expect(patch).not.toMatch(/^\+.*\.delegate = (column\.)?delegate$/m);
  });

  it("ask a screen that prevents removal on an iOS back swipe instead of turning the swipe off", () => {
    const patch = read(join(root, "../../patches/nitro-ui-navigation@0.4.0.patch"));
    const delegate = patch.slice(patch.indexOf("NitroUINavigation/NavigationControllerDelegate.swift"));
    // The stack's own delegate takes the swipe while the top screen prevents removal, and reports it.
    expect(delegate).toContain(
      "controller.isNavigationBarHidden || hidesBack || Self.visibleScreenPrevents(controller)",
    );
    expect(delegate).toMatch(
      /screen\.preventNativeDismiss \{\n\+\s+reportSwipeAttempt\(on: screen\)\n\+\s+return false/,
    );
    expect(delegate).toContain("screen.notifyDismissAttempt()");
    // A prevented stack keeps its pop gestures; only the stacks around it lose theirs.
    const popGestures = patch.slice(patch.indexOf("NitroUINavigation/PopGestures.swift"));
    expect(popGestures).toContain("+    let enabled = !innerClaims\n");
    expect(popGestures).not.toContain("+    let enabled = !innerClaims && !prevented");
  });

  it("start the process runtime from the APK asset without copying the bundle", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.4.0.patch"));
    const host = patch.slice(patch.indexOf("runtime/NitroRuntimeHost.kt"));
    expect(host).toContain("runtime.evaluateAsset(context.applicationContext.assets, bundleAsset)");
    expect(host).not.toContain("copyTo(");
  });

  it("keep the runtime running after the Activity finishes while finishInBackground work holds it", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.4.0.patch"));
    // A paused runtime queues timers and callbacks, so the work never ended and its job was lost.
    expect(patch).toContain("+    if (!NitroRuntimeHost.isRetained) runtime?.setActive(false)");
    expect(patch).toContain(
      "+    if (isChangingConfigurations || !NitroRuntimeHost.isRetained) session.runtime?.setActive(false)",
    );
    const source = read(join(kotlinDir, "HybridBackgroundTasks.kt"));
    const registry = source.slice(
      source.indexOf("internal object FinishRegistry"),
      source.indexOf("class FinishWorker"),
    );
    expect(registry.indexOf("NitroRuntimeHost.retain()")).toBeGreaterThan(registry.indexOf("fun begin"));
    expect(registry.match(/NitroRuntimeHost\.release\(\)/g)).toHaveLength(2);
  });

  it("hide the app under the iOS lock cover from VoiceOver, and restore it on hide", () => {
    const source = read(join(root, "ios/Biometrics.swift"));
    const cover = source.slice(source.indexOf("final class LockCover"), source.indexOf("class LockCoverController"));
    const show = cover.slice(cover.indexOf("func show("), cover.indexOf("func hide()"));
    const hide = cover.slice(cover.indexOf("private func hideNow()"));
    expect(show).toContain("window.accessibilityElementsHidden = true");
    expect(hide).toContain("entry.window.accessibilityElementsHidden = entry.wasHidden");
  });

  it("hide the app under the Android lock cover from TalkBack, and restore it on detach", () => {
    const source = read(join(kotlinDir, "Biometrics.kt"));
    const cover = source.slice(source.indexOf("internal object LockCover"));
    expect(cover).toContain("IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS");
    const attach = cover.slice(cover.indexOf("private fun attach()"), cover.indexOf("private fun build("));
    expect(attach.indexOf("hideFromAccessibility(activity)")).toBeLessThan(attach.indexOf("addView(next"));
    const detach = cover.slice(
      cover.indexOf("private fun detach()"),
      cover.indexOf("private fun hideFromAccessibility"),
    );
    expect(detach).toContain("revealToAccessibility()");
  });

  it("clear FLAG_SECURE on Android only from windows the privacy shield marked itself", () => {
    const source = read(join(kotlinDir, "Biometrics.kt"));
    const shield = source.slice(
      source.indexOf("internal object PrivacyShield"),
      source.indexOf("internal object LockCover"),
    );
    const apply = shield.slice(shield.indexOf("fun apply(window: android.view.Window)"));
    // Already secure with the shield off: an app's own secure dialog keeps its flag.
    const off = apply.slice(apply.indexOf("} else"));
    expect(off).toContain("owned.remove(window)");
    expect(off.indexOf("owned.remove(window)")).toBeLessThan(
      off.indexOf("clearFlags(WindowManager.LayoutParams.FLAG_SECURE)"),
    );
    // On, off, on: the shield takes ownership only of a window it found unsecured.
    const on = apply.slice(0, apply.indexOf("} else"));
    expect(on).toContain("FLAG_SECURE) == 0");
    expect(on.indexOf("FLAG_SECURE) == 0")).toBeLessThan(on.indexOf("owned.add(window)"));
  });

  it("keeps the lock's and a screen's reasons for the Android shield apart", () => {
    const source = read(join(kotlinDir, "Biometrics.kt"));
    const shield = source.slice(
      source.indexOf("internal object PrivacyShield"),
      source.indexOf("internal object LockCover"),
    );
    // A screen's request never writes the lock's flag, and the flag is on when either asks.
    expect(shield).toContain("fun setScreen(");
    expect(shield.slice(shield.indexOf("fun setScreen("), shield.indexOf("private fun refresh"))).not.toContain(
      "lockEnabled =",
    );
    expect(shield).toMatch(/lockEnabled \|\|\s+screenBlocksCapture/);
    // The recents snapshot is turned back on only when this shield turned it off, and never under the lock.
    expect(shield).toContain("recentsHidden");
    expect(shield).toContain("!lockEnabled");
  });

  it("removes only the iOS covers a screen put up when the scene is active again", () => {
    const source = read(join(root, "ios/Biometrics.swift"));
    const shield = source.slice(source.indexOf("final class PrivacyShield"), source.indexOf("final class LockCover"));
    const uncover = shield.slice(shield.indexOf("func uncoverScreen"), shield.indexOf("func release()"));
    expect(uncover).toContain("!entry.byLock");
    // The lock's cover stays until JavaScript releases it.
    expect(shield.slice(shield.indexOf("func release()"))).toContain("removeLockCovers");
    expect(read(join(root, "ios/FlyckSceneDelegate.swift"))).toContain("uncoverScreen(scene)");
  });

  it("cover the Android switcher-only screen's sheets with a window of its own, never secure, and only its own", () => {
    const source = read(join(kotlinDir, "Biometrics.kt"));
    const shield = source.slice(
      source.indexOf("internal object PrivacyShield"),
      source.indexOf("internal object LockCover"),
    );
    const add = shield.slice(
      shield.indexOf("private fun addSwitcherCover"),
      shield.indexOf("private fun removeSwitcherCover"),
    );
    // A view inside the activity's decor cannot draw over a sheet's dialog window.
    expect(add).toContain("windowManager.addView(cover, params)");
    expect(add).not.toContain("decor");
    expect(add).not.toContain("FLAG_SECURE");
    // A sheet that starts while the app is out of front goes under the cover again.
    const watcher = shield.slice(shield.indexOf("private val dialogWatcher"), shield.indexOf("private fun refresh"));
    expect(watcher).toContain("raiseSwitcherCover()");
    // Resume removes the switcher cover only; the lock's window and the secure flag are left alone.
    const foreground = shield.slice(shield.indexOf("fun onForeground()"), shield.indexOf("fun onDestroyed("));
    expect(foreground).not.toContain("LockCover");
    expect(foreground).not.toContain("clearFlags");
    // A recreated activity drops the old activity's cover window.
    const activity = read(join(kotlinDir, "FlyckActivity.kt"));
    expect(activity).toContain("PrivacyShield.onDestroyed(this)");
    expect(read(join(kotlinDir, "HybridToastOverlay.kt"))).toContain("PrivacyShield.raiseSwitcherCover()");
  });

  it("restyle Android buttons and segmented controls that move into an activity with another colour scheme", () => {
    const source = read(join(kotlinDir, "ui/HybridControls.kt"));
    const button = source.slice(source.indexOf("class HybridControlButton"), source.indexOf("internal fun themeTint"));
    const segmented = source.slice(source.indexOf("class HybridControlSegmented"));
    expect(button).toContain("onSchemeChange(button)");
    expect(segmented).toContain("onSchemeChange(group)");
    // Colours come from the scheme the control shows now, not the theme it was built with.
    expect(source.slice(source.indexOf("private fun applyVariant"))).toContain("currentMaterial(button)");
    expect(segmented).toContain("currentMaterial(group)");
  });

  it("build every Android control from the app's palette, not stock Material 3", () => {
    const theme = read(join(kotlinDir, "ui/ControlTheme.kt"));
    expect(theme).toContain("DynamicColors.wrapContextIfAvailable(material)");
    expect(theme).toContain("SchemeContent(");
    for (const file of [
      "HybridControls.kt",
      "HybridSharedControls.kt",
      "HybridAndroidControls.kt",
      "HybridIconPager.kt",
    ]) {
      expect(read(join(kotlinDir, "ui", file))).not.toContain("Theme_Material3_DayNight");
    }
  });

  it("give Android buttons Material's disabled colours and a ripple per style, and destructive ones the error roles", () => {
    const source = read(join(kotlinDir, "ui/HybridControls.kt"));
    const variant = source.slice(source.indexOf("private fun applyVariant"));
    expect(variant).toContain("-android.R.attr.state_enabled");
    expect(variant).toContain("withAlpha(onSurface, 0.12f)");
    expect(variant).toContain("withAlpha(onSurface, 0.38f)");
    expect(variant).toContain("button.rippleColor");
    expect(variant).toContain("colorOnError");
    expect(variant).not.toContain("ColorStateList.valueOf(accent)");
  });

  it("use Material's date and time pickers and show an action sheet as a bottom sheet", () => {
    const source = read(join(kotlinDir, "ui/HybridSharedControls.kt"));
    expect(source).toContain("MaterialDatePicker.Builder.datePicker()");
    expect(source).toContain("MaterialTimePicker.Builder()");
    expect(source).not.toContain("DatePickerDialog(");
    const dialogs = source.slice(source.indexOf("class HybridControlDialogs"));
    expect(dialogs).toContain("showActionSheet(");
    expect(dialogs).toContain("BottomSheetDragHandleView");
  });
});

describe("navigation patch native sources", () => {
  const patch = read(join(root, "../../patches/nitro-ui-navigation@0.4.0.patch"));
  it("forward size transitions and trait changes from the tab bar controller to its accessory", () => {
    const start = patch.indexOf("final class ScreenTabBarController");
    const controller = patch.slice(start, patch.indexOf("\n+}\n", start));
    expect(controller).toMatch(
      /viewWillTransition\(to size: CGSize, with coordinator[^)]*\)[\s\S]*?accessoryController\?\.viewWillTransition\(to: size, with: coordinator\)/,
    );
    expect(controller).toMatch(/traitCollectionDidChange[\s\S]*?accessoryController\?\.traitCollectionDidChange/);
  });
  it("recompute Android's effective content background on every assignment, so a cleared colour falls back", () => {
    const start = patch.indexOf("override var contentBackgroundColor: Double? = null");
    const setter = patch.slice(start, patch.indexOf("internal var contentBackgroundArgb", start));
    expect(setter).toContain("updateBackgroundColor(AndroidHost.context)");
    expect(setter).not.toMatch(/contentBackgroundArgb\?\.let/);
  });
});

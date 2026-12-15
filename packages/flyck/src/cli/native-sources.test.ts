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

  it("let a finishing Activity release only its window, never the process runtime", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.6.0.patch"));
    const session = patch.slice(patch.indexOf("runtime/NitroSession.kt"));
    expect(session).toContain("+  override fun onCleared() = detach()");
    const detach = session.slice(session.indexOf("+  fun detach()"), session.indexOf("onCleared"));
    expect(detach).not.toContain("NitroRuntimeHost.close()");
  });

  it("keep UIKit's back swipe when a stack's delegate can fade its transitions", () => {
    const patch = read(join(root, "../../patches/nitro-ui-navigation@0.6.0.patch"));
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

  it("drives the reduced-motion fade interactively and restores the stock swipe", () => {
    const patch = read(join(root, "../../patches/nitro-ui-navigation@0.6.0.patch"));
    const delegate = patch.slice(
      patch.indexOf("NitroUINavigation/NavigationControllerDelegate.swift"),
      patch.indexOf("diff --git a/Sources/NitroUINavigation/PopGestures.swift"),
    );
    expect(delegate).toContain("UIScreenEdgePanGestureRecognizer(target: self");
    expect(delegate).toContain("interaction = UIPercentDrivenInteractiveTransition()");
    expect(delegate).toContain("interactionControllerFor animationController:");
    expect(delegate).toContain("interaction?.update(progress)");
    expect(delegate).toContain("interaction?.finish()");
    expect(delegate).toContain("case .cancelled, .failed:");
    expect(delegate).toContain("interaction?.cancel()");
    expect(delegate).toContain("fadeEdge.view?.removeGestureRecognizer(fadeEdge)");
    expect(delegate).toContain("gestureRecognizer === fadeEdge");
    expect(delegate).toContain("edge.edges == .right ? -1 : 1");
  });

  it("ask a screen that prevents removal on an iOS back swipe instead of turning the swipe off", () => {
    const patch = read(join(root, "../../patches/nitro-ui-navigation@0.6.0.patch"));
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
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.6.0.patch"));
    const host = patch.slice(patch.indexOf("runtime/NitroRuntimeHost.kt"));
    expect(host).toContain("runtime.evaluateAsset(context.applicationContext.assets, bundleAsset)");
    expect(host).not.toContain("copyTo(");
  });

  it("hide the app under the iOS lock cover from VoiceOver, and restore it on hide", () => {
    const source = read(join(root, "ios/PrivacyShield.swift"));
    const cover = source.slice(source.indexOf("final class LockCover"), source.indexOf("class LockCoverController"));
    const show = cover.slice(cover.indexOf("func show("), cover.indexOf("func hide()"));
    const hide = cover.slice(cover.indexOf("private func hideNow()"));
    expect(show).toContain("window.accessibilityElementsHidden = true");
    expect(hide).toContain("entry.window.accessibilityElementsHidden = entry.wasHidden");
  });

  it("hide the app under the Android lock cover from TalkBack, and restore it on detach", () => {
    const source = read(join(kotlinDir, "PrivacyShield.kt"));
    const cover = source.slice(source.indexOf("\nobject LockCover"));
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
    const source = read(join(kotlinDir, "PrivacyShield.kt"));
    const shield = source.slice(source.indexOf("\nobject PrivacyShield"), source.indexOf("\nobject LockCover"));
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
    const source = read(join(kotlinDir, "PrivacyShield.kt"));
    const shield = source.slice(source.indexOf("\nobject PrivacyShield"), source.indexOf("\nobject LockCover"));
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
    const source = read(join(root, "ios/PrivacyShield.swift"));
    const shield = source.slice(source.indexOf("final class PrivacyShield"), source.indexOf("final class LockCover"));
    const uncover = shield.slice(shield.indexOf("func uncoverScreen"), shield.indexOf("func release()"));
    expect(uncover).toContain("!entry.byLock");
    // The lock's cover stays until JavaScript releases it.
    expect(shield.slice(shield.indexOf("func release()"))).toContain("removeLockCovers");
    expect(read(join(root, "ios/Subscribers/InTreeSceneSubscribers.swift"))).toContain("uncoverScreen(scene)");
  });

  it("cover the Android switcher-only screen's sheets with a window of its own, never secure, and only its own", () => {
    const source = read(join(kotlinDir, "PrivacyShield.kt"));
    const shield = source.slice(source.indexOf("\nobject PrivacyShield"), source.indexOf("\nobject LockCover"));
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
    const activity = read(join(kotlinDir, "InTreeActivityListeners.kt"));
    expect(activity).toContain("PrivacyShield.onDestroyed(activity)");
  });

  it("never cover an Android activity being torn down, and always drop its cover window on destroy", () => {
    const source = read(join(kotlinDir, "PrivacyShield.kt"));
    const shield = source.slice(source.indexOf("\nobject PrivacyShield"), source.indexOf("\nobject LockCover"));
    // A relaunch pauses the old activity: a cover added then is never seen and leaks its window.
    const guard = shield.slice(shield.indexOf("private fun canCover"), shield.indexOf("fun onBackground("));
    for (const state of ["isFinishing", "isChangingConfigurations", "isDestroyed"]) expect(guard).toContain(state);
    const background = shield.slice(shield.indexOf("fun onBackground("), shield.indexOf("fun onForeground()"));
    const raise = shield.slice(
      shield.indexOf("fun raiseSwitcherCover()"),
      shield.indexOf("private fun addSwitcherCover"),
    );
    expect(background).toContain("canCover(activity)");
    expect(raise).toContain("canCover(activity)");
    // A window added this frame is not attached yet; removal must not wait for that.
    const remove = shield.slice(shield.indexOf("private fun removeSwitcherCover"), shield.indexOf("fun apply(window"));
    expect(remove).toContain("removeViewImmediate(cover)");
    expect(remove).not.toContain("isAttachedToWindow");
    const covered = shield.slice(shield.indexOf("fun onBackground("), shield.indexOf("fun onForeground()"));
    expect(covered).not.toContain("isAttachedToWindow");
    const destroyed = shield.slice(shield.indexOf("fun onDestroyed("), shield.indexOf("fun raiseSwitcherCover()"));
    expect(destroyed).toContain("removeSwitcherCover()");
    expect(read(join(kotlinDir, "InTreeActivityListeners.kt"))).toContain(
      "override fun onDestroy(activity: FlyckActivity) = PrivacyShield.onDestroyed(activity)",
    );
    // The lock's cover too: the recreated activity shows it again, the old one never keeps it.
    expect(destroyed).toContain("LockCover.onDestroyed(activity)");
    const lock = source.slice(source.indexOf("\nobject LockCover"));
    const attach = lock.slice(lock.indexOf("private fun attach()"), lock.indexOf("private fun build("));
    for (const state of ["isFinishing", "isChangingConfigurations", "isDestroyed"]) expect(attach).toContain(state);
    const lockDestroyed = lock.slice(lock.indexOf("fun onDestroyed("), lock.indexOf("private fun detach()"));
    expect(lockDestroyed).toContain("detach()");
    const detach = lock.slice(lock.indexOf("private fun detach()"), lock.indexOf("private fun hideFromAccessibility"));
    expect(detach).not.toContain("isAttachedToWindow");
  });

  it("build every Android control from the app's palette, not stock Material 3", () => {
    const theme = read(join(kotlinDir, "ControlTheme.kt"));
    expect(theme).toContain("DynamicColors.wrapContextIfAvailable(material)");
    expect(theme).toContain("SchemeContent(");
  });
});

describe("navigation patch native sources", () => {
  const patch = read(join(root, "../../patches/nitro-ui-navigation@0.6.0.patch"));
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

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

// The native sources can't run in unit tests; these pin the consent and teardown rules they must keep.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const kotlin = (module: string, name: string) =>
  read(`${module}/android/src/main/java/com/margelo/nitro/${module}/${name}.kt`);

describe("Bluetooth", () => {
  const swift = read("bluetooth/ios/HybridBluetooth.swift");
  const android = kotlin("bluetooth", "HybridBluetooth");

  it("iOS creates a central manager only after access is granted, since creating one prompts", () => {
    const creations = swift.match(/CBCentralManager\(/g) ?? [];
    expect(creations).toHaveLength(1);
    const guard = swift.indexOf("guard CBManager.authorization == .allowedAlways");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(swift.indexOf("CBCentralManager("));
    expect(swift).toContain("CBCentralManagerOptionShowPowerAlertKey: false");
    expect(swift).not.toMatch(/requestAuthorization|requestAccess/);
  });

  it("Android checks permissions itself and never asks", () => {
    expect(android).not.toMatch(/PermissionRequests|requestPermissions/);
    expect(android).toContain("Manifest.permission.BLUETOOTH_SCAN");
    expect(android).toContain("PackageManager.FEATURE_BLUETOOTH_LE");
  });

  it("both platforms end scans and links on teardown", () => {
    expect(swift).toMatch(/deinit \{[\s\S]*Self\.close\(central\)/);
    expect(swift).toMatch(/private static func close[\s\S]*stopScan\(\)[\s\S]*cancelPeripheralConnection/);
    expect(android).toContain("RuntimeResources.register(this)");
    expect(android).toMatch(/private fun closeNow\(\)[\s\S]*stopScan[\s\S]*drop\(link[\s\S]*unregisterReceiver\(\)/);
    expect(android).toMatch(/private fun drop[\s\S]*it\.close\(\)/);
  });
});

describe("NFC", () => {
  it("accepts only one tag and checks cancellation before writing", () => {
    const android = kotlin("nfc", "HybridNfc");
    expect(android).toContain("session.claimed.compareAndSet(false, true)");
    expect(android).toMatch(/if \(session.done.get\(\)\) return\s+it.writeNdefMessage/);
    expect(android).toMatch(/if \(session.done.get\(\)\) return\s+it.format/);
    const swift = read("nfc/ios/HybridNfc.swift");
    expect(swift).toContain("guard settle != nil, !claimed");
    expect(swift).toMatch(/tag.queryNDEFStatus[\s\S]*guard self.settle != nil[\s\S]*tag.writeNDEF/);
  });

  it("Android leaves reader mode when a session ends or the app leaves the foreground", () => {
    const android = kotlin("nfc", "HybridNfc");
    expect(android).toMatch(/fun finish[\s\S]*disableReaderMode\(activity\)/);
    expect(android).toMatch(/override fun onPause[\s\S]*cancelled/);
    expect(android).toMatch(/override fun close\(\) = cancel\(\)/);
  });

  it("iOS ends its reader session on every outcome", () => {
    const swift = read("nfc/ios/HybridNfc.swift");
    expect(swift).toMatch(/func finish[\s\S]*session\?\.invalidate\(\)[\s\S]*session\?\.invalidate\(errorMessage:/);
    expect(swift).toContain("NFCNDEFReaderSession.readingAvailable");
  });
});

describe("maps", () => {
  it("never asks for location permission on either platform", () => {
    const swift = read("maps/ios/HybridFlyckMapView.swift");
    const android = kotlin("maps", "HybridFlyckMapView");
    expect(swift).not.toMatch(/requestWhenInUseAuthorization|requestAlwaysAuthorization/);
    expect(android).not.toMatch(/PermissionRequests|requestPermissions/);
    expect(swift).toMatch(/case \.authorizedAlways, \.authorizedWhenInUse: view\.showsUserLocation = true/);
  });

  it("Android checks the API key and Play services before creating the SDK's map", () => {
    const android = kotlin("maps", "HybridFlyckMapView");
    const check = android.indexOf("val reason = unavailable(shell.context)");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(android.indexOf("MapView(shell.context)"));
    expect(android).toContain('const val API_KEY_META_DATA = "com.google.android.geo.API_KEY"');
    expect(android).toMatch(/override fun close\(\)[\s\S]*onDestroy\(\)/);
  });
});

describe("Audio background playback", () => {
  const swift = read("audio/ios/HybridAudioPlayer.swift");
  const session = read("audio/ios/HybridAudioRecorder.swift");
  const nowPlaying = read("audio/ios/NowPlaying.swift");
  const android = kotlin("audio", "HybridAudioPlayer");
  const controls = kotlin("audio", "MediaControls");

  it("stays opt-in: players use the voice category and focus unless background playback is on", () => {
    expect(swift).toContain("try AudioSession.acquire(id, use: nowPlaying == nil ? .voice : .background)");
    expect(session).toMatch(/if use == \.background && recorders\.subtracting\(\[owner\]\)\.isEmpty/);
    expect(android).toContain("(if (nowPlaying != null) lastingFocus else focus).acquire()");
  });

  it("reports a host without the native wiring instead of failing", () => {
    expect(swift).toContain("AudioSession.backgroundModeDeclared ? .available : .notconfigured");
    expect(controls).toContain("NativeBackgroundSupport.NOTCONFIGURED");
    expect(controls).toContain("FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK == 0");
    expect(swift).toMatch(/guard support == \.available else \{ return support \}/);
    expect(android).toMatch(/if \(support != NativeBackgroundSupport\.AVAILABLE\) return support/);
  });

  it("takes the system controls down and releases the session on unload and teardown", () => {
    expect(swift).toMatch(/func unload\(\)[\s\S]*endBackground\(\)[\s\S]*AudioSession\.release\(id\)/);
    expect(swift).toMatch(/deinit \{[\s\S]*AudioSession\.release\(id\)[\s\S]*NowPlaying\.resignIfOrphaned\(\)/);
    expect(nowPlaying).toMatch(/static func resign[\s\S]*removeTargets\(\)[\s\S]*nowPlayingInfo = nil/);
    expect(android).toMatch(/override fun unload\(\)[\s\S]*release\(\)[\s\S]*endBackground\(\)/);
    expect(android).toContain("RuntimeResources.register(this)");
    expect(android).toContain("override fun close() = unload()");
    expect(controls).toMatch(
      /private fun tearDown\(\)[\s\S]*stopSelf\(\)[\s\S]*cancel\(NOTIFICATION_ID\)[\s\S]*release\(\)/,
    );
  });

  it("starts the Android service in the foreground with the media playback type at once", () => {
    expect(controls).toMatch(/else -> \{[\s\S]*promote\(MediaControls\.notification\(this\)\)/);
    expect(controls).toContain(
      "startForeground(MediaControls.NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)",
    );
    expect(controls).toContain("class FlyckAudioPlaybackService : Service()");
    expect(controls).toMatch(/else if \(!MediaControls.isPlaying\(\)\) \{[\s\S]*demote\(\)/);
  });

  it("declares the service the plugin writes into the manifest", async () => {
    const { AUDIO_SERVICE } = await import("../plugin/audio");
    expect(AUDIO_SERVICE).toBe("com.margelo.nitro.audio.FlyckAudioPlaybackService");
    expect(controls).toMatch(/^package com\.margelo\.nitro\.audio$/m);
  });
});

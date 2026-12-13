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

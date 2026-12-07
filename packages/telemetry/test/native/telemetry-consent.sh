#!/bin/bash
set -euo pipefail
router_root="$(cd "$(dirname "$0")/../.." && pwd)"
check_root="$(mktemp -d /tmp/flyck-telemetry-check.XXXXXX)"
trap 'rm -rf "$check_root"' EXIT
mkdir -p "$check_root/Consent.app/Contents/MacOS"
cat > "$check_root/Consent.app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>test.flyck.telemetry-consent</string>
<key>CFBundleExecutable</key><string>Consent</string>
<key>FlyckSentry</key><dict><key>dsn</key><string>https://test@example.com/1</string></dict>
</dict></plist>
PLIST
swiftc "$router_root/ios/TelemetrySentry.swift" "$router_root/../flyck/ios/Subscribers/FlyckAppDelegateSubscriber.swift" "$router_root/ios/Subscribers/TelemetryAppDelegateSubscriber.swift" "$router_root/test/native/telemetry-consent.swift" -o "$check_root/Consent.app/Contents/MacOS/Consent"
# Isolate the process's preferences and cache from the developer's real apps.
CFFIXED_USER_HOME="$check_root" "$check_root/Consent.app/Contents/MacOS/Consent"

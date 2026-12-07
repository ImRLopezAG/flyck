import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseTelemetryOptions, resolveSentryDsn, type TelemetryPluginOptions } from "../plugin/telemetry";
import { parsePlist, writePlist, type PlistValue } from "flyck/cli-kit";
import { iosAppFolder } from "flyck/cli-kit";
import { type Output } from "flyck/cli-kit";
import { withAppDelegateBase } from "flyck/cli-kit";

export function readTelemetryEntry(root: string): TelemetryPluginOptions | undefined {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { bundler?: { plugins?: unknown[] } };
  for (const entry of app.bundler?.plugins ?? []) {
    if (entry === "@flyck/telemetry/plugin") return {};
    if (Array.isArray(entry) && entry[0] === "@flyck/telemetry/plugin") return parseTelemetryOptions(entry[1]);
  }
  return undefined;
}

const PACKAGE = "A18EF84242E84B5A91800001";
const PRODUCT = "A18EF84242E84B5A91800002";
const BUILD = "A18EF84242E84B5A91800003";
/** Adds the pinned SDK to the application target that links NitroUIApp, preserving other targets. */
export function withSentryPackage(source: string): string {
  if (source.includes(PACKAGE)) return source;
  let next = source.replace(/(packageReferences = \()/, `$1\n\t\t\t\t${PACKAGE} /* sentry-cocoa */,`);
  const nativeTarget = /[A-F0-9]{24}[^\n]*= \{\n\s*isa = PBXNativeTarget;[\s\S]*?\n\t\t\};/g;
  let phase: string | undefined;
  let linked = false;
  next = next.replace(nativeTarget, (target) => {
    if (!target.includes("/* NitroUIApp */")) return target;
    phase = /([A-F0-9]{24}) \/\* Frameworks \*\//.exec(target)?.[1];
    linked = true;
    return target.replace(/(packageProductDependencies = \()/, `$1\n\t\t\t\t${PRODUCT} /* Sentry */,`);
  });
  if (!linked || !phase || next === source)
    throw new Error("Telemetry setup cannot locate the NitroUIApp target/package references.");
  const start = next.indexOf(`${phase} /* Frameworks */ =`);
  const files = next.indexOf("files = (", start);
  if (start < 0 || files < 0) throw new Error("Telemetry setup cannot locate the app Frameworks phase.");
  const at = files + "files = (".length;
  next = next.slice(0, at) + `\n\t\t\t\t${BUILD} /* Sentry in Frameworks */,` + next.slice(at);
  return next.replace(
    /(objects = \{)/,
    `$1
    ${PACKAGE} /* sentry-cocoa */ = { isa = XCRemoteSwiftPackageReference; repositoryURL = "https://github.com/getsentry/sentry-cocoa.git"; requirement = { kind = exactVersion; version = 8.55.0; }; };
    ${PRODUCT} /* Sentry */ = { isa = XCSwiftPackageProductDependency; package = ${PACKAGE}; productName = "Sentry-Dynamic"; };
    ${BUILD} /* Sentry in Frameworks */ = { isa = PBXBuildFile; productRef = ${PRODUCT}; };`,
  );
}

export function telemetryPrivacy(plist: Record<string, PlistValue>, options: TelemetryPluginOptions) {
  const types: string[] = [];
  if (options.native?.sentry)
    types.push(
      "NSPrivacyCollectedDataTypeCrashData",
      "NSPrivacyCollectedDataTypePerformanceData",
      "NSPrivacyCollectedDataTypeOtherDiagnosticData",
      "NSPrivacyCollectedDataTypeUserID",
    );
  if (options.posthog) types.push("NSPrivacyCollectedDataTypeProductInteraction", "NSPrivacyCollectedDataTypeUserID");
  const existing = Array.isArray(plist.NSPrivacyCollectedDataTypes) ? plist.NSPrivacyCollectedDataTypes : [];
  const declarations = [...existing];
  for (const type of new Set(types)) {
    const purposes = [
      ...(options.posthog &&
      ["NSPrivacyCollectedDataTypeProductInteraction", "NSPrivacyCollectedDataTypeUserID"].includes(type)
        ? ["NSPrivacyCollectedDataTypePurposeAnalytics"]
        : []),
      ...(options.native?.sentry && type !== "NSPrivacyCollectedDataTypeProductInteraction"
        ? ["NSPrivacyCollectedDataTypePurposeAppFunctionality"]
        : []),
    ];
    const index = declarations.findIndex(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        !Array.isArray(item) &&
        "NSPrivacyCollectedDataType" in item &&
        item.NSPrivacyCollectedDataType === type,
    );
    const prior = index < 0 ? {} : (declarations[index] as Record<string, PlistValue>);
    const previousPurposes = Array.isArray(prior.NSPrivacyCollectedDataTypePurposes)
      ? prior.NSPrivacyCollectedDataTypePurposes
      : [];
    const declaration = {
      ...prior,
      NSPrivacyCollectedDataType: type,
      NSPrivacyCollectedDataTypeLinked: true,
      NSPrivacyCollectedDataTypeTracking: prior.NSPrivacyCollectedDataTypeTracking ?? false,
      NSPrivacyCollectedDataTypePurposes: [...new Set([...previousPurposes, ...purposes])],
    };
    if (index < 0) declarations.push(declaration);
    else declarations[index] = declaration;
  }
  return {
    ...plist,
    NSPrivacyTracking: plist.NSPrivacyTracking ?? false,
    NSPrivacyCollectedDataTypes: declarations,
  };
}

export function planTelemetry(root: string) {
  const options = readTelemetryEntry(root);
  const outputs: Output[] = [];
  const notes: string[] = [];
  if (!options) return { outputs, notes };
  const sentry = options.native?.sentry;
  const dsn = resolveSentryDsn(options);
  const ios = iosAppFolder(root);
  if (sentry) {
    const path = join(ios, "Info.plist");
    const plist = parsePlist(readFileSync(path, "utf8")) as Record<string, PlistValue>;
    outputs.push({
      path,
      text: writePlist({
        ...plist,
        FlyckSentry: { dsn: dsn!, release: sentry.release ?? "", environment: sentry.environment ?? "" },
      }),
    });
    const delegate = join(ios, "AppDelegate.swift");
    const updated = withAppDelegateBase(readFileSync(delegate, "utf8"));
    if (updated === undefined)
      throw new Error("Telemetry setup needs an AppDelegate subclass of NitroUIAppDelegate or FlyckAppDelegate.");
    outputs.push({ path: delegate, text: updated });
    const project = readdirSync(join(root, "ios")).find((name) => name.endsWith(".xcodeproj"));
    if (!project) throw new Error("Telemetry setup needs an Xcode project.");
    const pbx = join(root, "ios", project, "project.pbxproj");
    outputs.push({ path: pbx, text: withSentryPackage(readFileSync(pbx, "utf8")) });
    const gradle = join(root, "android/app/build.gradle.kts");
    const source = readFileSync(gradle, "utf8");
    const marker = "// telemetry-adapters — begin";
    const clean = source
      .replace(/\n?\/\/ telemetry-adapters — begin[\s\S]*?\/\/ telemetry-adapters — end\n?/g, "\n")
      .trimEnd();
    outputs.push({
      path: gradle,
      text: `${clean}\n\n${marker}\ndependencies { implementation("io.sentry:sentry-android:7.22.6") }\nandroid { buildTypes { getByName("release") { proguardFiles("flyck-telemetry.pro") } } }\n// telemetry-adapters — end\n`,
    });
    outputs.push({
      path: join(root, "android/app/flyck-telemetry.pro"),
      text: "# Reflection bridge to the optional native Sentry SDK.\n-keep class io.sentry.** { *; }\n",
    });
    // The raw resource avoids emitting DSNs into JS and supplies the process-start native SDK.
    outputs.push({
      path: join(root, "android/app/src/main/res/raw/flyck_sentry.json"),
      text: JSON.stringify({ dsn, release: sentry.release, environment: sentry.environment }) + "\n",
    });
    const manifest = join(root, "android/app/src/main/AndroidManifest.xml");
    let xml = readFileSync(manifest, "utf8");
    const autoInit = '<meta-data android:name="io.sentry.auto-init" android:value="false" />';
    if (!xml.includes('android:name="io.sentry.auto-init"')) {
      xml = xml.replace("</application>", `  ${autoInit}\n  </application>`);
    } else {
      xml = xml.replace(
        /(<meta-data\b(?=[^>]*android:name="io\.sentry\.auto-init")[^>]*android:value=")[^"]*(")/g,
        "$1false$2",
      );
    }
    xml = xml.replace(
      /\s*<provider\b[^>]*android:name="com\.margelo\.nitro\.flyck(?:_telemetry)?\.TelemetryInitProvider"[^>]*\/>/g,
      "",
    );
    xml = xml.replace(/\s*<!-- flyck telemetry: begin -->[\s\S]*?<!-- flyck telemetry: end -->/g, "");
    xml = xml.replace(
      "</application>",
      '  <!-- flyck telemetry: begin -->\n  <provider android:name="com.margelo.nitro.flyck_telemetry.TelemetryInitProvider" android:authorities="${applicationId}.flyck.telemetry" android:exported="false" android:initOrder="100" />\n  <!-- flyck telemetry: end -->\n  </application>',
    );
    outputs.push({ path: manifest, text: xml });
  }
  const privacy = join(ios, "PrivacyInfo.xcprivacy");
  const existing = existsSync(privacy) ? (parsePlist(readFileSync(privacy, "utf8")) as Record<string, PlistValue>) : {};
  outputs.push({ path: privacy, text: writePlist(telemetryPrivacy(existing, options)) });
  notes.push(
    "Android Data safety checklist: declare crash logs, diagnostics and performance data for Sentry; app interactions for PostHog; user IDs when identify() is used. Review custom event properties, retention, deletion, encryption in transit and vendor sharing in Play Console. Verify the iOS privacy manifest is included in the app target. Native crash collection stays off until consent is granted and uses the persisted choice on later launches.",
  );
  return { outputs, notes };
}

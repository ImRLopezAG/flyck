import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { planSimulatorArchs } from "./simulator-archs";
import { applySplash } from "flyck/cli-kit";

const pbx = `/* Begin XCBuildConfiguration section */
		A1 /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				ALWAYS_SEARCH_USER_PATHS = NO;
				SDKROOT = iphoneos;
			};
			name = Debug;
		};
		B1 /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				OTHER_SWIFT_FLAGS = "$(inherited)";
				PRODUCT_NAME = "$(TARGET_NAME)";
			};
			name = Debug;
		};
		B2 /* Release */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
				PRODUCT_NAME = "$(TARGET_NAME)";
			};
			name = Release;
		};
`;

let root: string;
const project = () => join(root, "ios/App.xcodeproj/project.pbxproj");
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-archs-"));
  mkdirSync(join(root, "ios/App.xcodeproj"), { recursive: true });
  mkdirSync(join(root, "src/lib"), { recursive: true });
  writeFileSync(project(), pbx);
  writeFileSync(join(root, "src/index.tsx"), 'import { Text } from "flyck";\n');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("leaves the project alone when the app does not use @flyck/db", () => {
  expect(planSimulatorArchs(root).outputs).toEqual([]);
});

test("excludes x86_64 from simulator builds in each target configuration when the app uses @flyck/db", () => {
  writeFileSync(join(root, "src/lib/db.ts"), 'import { openDatabase } from "@flyck/db";\n');
  applySplash(root, planSimulatorArchs(root).outputs);
  const text = readFileSync(project(), "utf8");
  expect(text.match(/"EXCLUDED_ARCHS\[sdk=iphonesimulator\*\]" = x86_64;/g)).toHaveLength(2);
  expect(text).toContain('\t\t\t\t"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = x86_64;\n\t\t\t\tPRODUCT_NAME');
  expect(text.split("SDKROOT = iphoneos;")[0]).not.toContain("EXCLUDED_ARCHS");
});

test("writing twice changes nothing the second time", () => {
  writeFileSync(join(root, "src/lib/db.ts"), "export * from '@flyck/db';\n");
  applySplash(root, planSimulatorArchs(root).outputs);
  const once = readFileSync(project(), "utf8");
  expect(planSimulatorArchs(root).outputs).toEqual([]);
  expect(readFileSync(project(), "utf8")).toBe(once);
});

test("keeps the setting a project already has", () => {
  writeFileSync(join(root, "src/lib/db.ts"), 'import "@flyck/db";\n');
  writeFileSync(
    project(),
    pbx.replace(/PRODUCT_NAME/, '"EXCLUDED_ARCHS[sdk=iphonesimulator*]" = x86_64;\n\t\t\t\tPRODUCT_NAME'),
  );
  applySplash(root, planSimulatorArchs(root).outputs);
  expect(readFileSync(project(), "utf8").match(/EXCLUDED_ARCHS/g)).toHaveLength(2);
});

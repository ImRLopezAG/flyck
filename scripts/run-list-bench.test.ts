import { expect, test } from "vite-plus/test";
import { parseAndroidEnvironment } from "./run-list-bench";

test("benchmark records the guest renderer even when the AVD requests host graphics", () => {
  expect(
    parseAndroidEnvironment(
      "other\nGLES: ANGLE (SwiftShader Device)\n",
      "0-3,6\n",
      "61.56 101.00",
      "renderFrameRate 60.000004,",
      "pkgFlags=[ DEBUGGABLE HAS_CODE ]",
    ),
  ).toEqual({
    renderer: "ANGLE (SwiftShader Device)",
    softwareRendering: true,
    cores: 5,
    uptimeSeconds: 61,
    refreshHz: 60,
    debuggable: true,
  });
  expect(parseAndroidEnvironment("GLES: Apple M3 Ultra", "0", "", "", "pkgFlags=[ HAS_CODE ]")).toMatchObject({
    softwareRendering: false,
    cores: 1,
    debuggable: false,
  });
});

test("missing device information is never reported as hardware acceleration", () => {
  const env = parseAndroidEnvironment("", "", "", "", "");
  expect(Object.values(env).every((value) => value === undefined)).toBe(true);
});

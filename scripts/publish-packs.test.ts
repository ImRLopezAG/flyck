import { expect, test } from "vite-plus/test";
import { checkReleaseTag, distTag } from "./publish-packs";

const packs = (version: string) => [
  { name: "flyck", version, tarball: "a.tgz" },
  { name: "@flyck/ui", version, tarball: "b.tgz" },
];

test("a prerelease publishes under its id, never latest", () => {
  expect(distTag("0.0.1-alpha.0")).toBe("alpha");
  expect(distTag("1.2.0-beta.3")).toBe("beta");
  expect(distTag("1.0.0")).toBe("latest");
  expect(() => distTag("1.0.0-0")).toThrow(/named id/);
  expect(() => distTag("1.0.0-latest.0")).toThrow(/reserved/);
  expect(() => distTag("next")).toThrow(/Not a release version/);
});

test("a prerelease id npm would read as a version range is refused", () => {
  expect(() => distTag("1.0.0-x.0")).toThrow(/version range/);
  expect(() => distTag("1.0.0-X.0")).toThrow(/version range/);
  expect(distTag("1.0.0-alpha.0")).toBe("alpha");
  expect(distTag("1.0.0-Latest.0")).toBe("Latest");
});

test("the release tag must equal the shared version", () => {
  expect(checkReleaseTag("v0.0.1-alpha.0", packs("0.0.1-alpha.0"))).toBe("0.0.1-alpha.0");
  expect(() => checkReleaseTag("v0.0.1-alpha.1", packs("0.0.1-alpha.0"))).toThrow(/must be v0.0.1-alpha.0/);
  expect(() => checkReleaseTag(undefined, packs("0.0.1-alpha.0"))).toThrow(/\(none\)/);
  expect(() => checkReleaseTag("main", packs("0.0.1-alpha.0"))).toThrow();
  expect(() =>
    checkReleaseTag("v1.0.0", [...packs("1.0.0"), { name: "@flyck/db", version: "1.0.1", tarball: "c.tgz" }]),
  ).toThrow(/share one version/);
});

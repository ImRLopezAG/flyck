import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_list");
const specDir = join(root, "nitrogen/generated/android/kotlin/com/margelo/nitro/flyck_list");
const read = (path: string) => readFileSync(path, "utf8");

describe("list native sources", () => {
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

  it("only skips a successful iOS cell binding while its portal and constraints are current", () => {
    const swift = read(join(root, "ios/FlyckList.swift"));
    // The same binding is used for a warm root and a normal cell. Item equality includes version.
    expect(
      swift.match(
        /FlyckListBinding\(item: item, width: width, height: height, horizontal: isHorizontal, epoch: bindEpoch\)/g,
      ),
    ).toHaveLength(2);
    expect(swift).toContain("binding = spare.binding");
    expect(swift).toContain("if !removed.isEmpty { self.bindEpoch += 1 }");
    expect(swift).toMatch(/func disconnect\(\) \{[\s\S]*?bindEpoch \+= 1/);
    const bind = swift.slice(swift.indexOf("private func bind(_ cell:"));
    expect(bind).toMatch(
      /cell\.constrain[\s\S]*?guard cell\.binding != binding[\s\S]*?cell\.binding = nil[\s\S]*?try renderer\.callSync[\s\S]*?cell\.binding = binding/,
    );
  });

  // A source check, not a device test: the fade is on the native cell's alpha, which no JS API can
  // read (a row's ViewRef is its content view inside the cell). The row behaviour around it (rows
  // rebinding in place, no re-render on index shifts) is covered on device in chat-bench's list harness.
  it("never fade or cross-fade chat rows while the list follows its anchor (list flicker)", () => {
    const kotlin = read(join(kotlinDir, "FlyckList.kt"));
    expect(kotlin).toContain("supportsChangeAnimations = false");
    expect(kotlin).toMatch(/animateAdd[\s\S]*anchorPosition == RecyclerView.NO_POSITION/);
    const swift = read(join(root, "ios/FlyckList.swift"));
    // Only updates that insert rows skip the animation; deletes and moves keep theirs.
    expect(swift).toContain(
      "let animating = animated && next != nil && !(anchorId != nil && !added.isEmpty) && !moved",
    );
    expect(swift).toContain("if animating { updates() } else { UIView.performWithoutAnimation(updates) }");
  });
});

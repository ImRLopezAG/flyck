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

  // Source checks, not device tests: memory warnings and frame timing cannot be raised in unit tests.
  // The JS side (pressure in, scale out) is covered in @flyck/ui's List.scheduling tests.
  it("implements the pressure methods the spec declares, on both platforms, in the generated ABI", () => {
    const spec = read(join(root, "src/specs/FlyckList.nitro.ts"));
    const swift = read(join(root, "ios/FlyckList.swift"));
    const kotlin = read(join(kotlinDir, "FlyckList.kt"));
    const generatedSwift = read(join(root, "nitrogen/generated/apple/swift/HybridFlyckListViewSpec.swift"));
    const generatedKotlin = read(join(specDir, "HybridFlyckListViewSpec.kt"));
    for (const method of ["setRenderAheadScale", "setOnMemoryPressure"]) {
      expect(spec).toContain(`${method}(`);
      expect(generatedSwift).toContain(`func ${method}(`);
      expect(generatedKotlin).toContain(`abstract fun ${method}(`);
      expect(swift).toContain(`func ${method}(`);
      expect(kotlin).toContain(`override fun ${method}(`);
    }
  });

  it("release prewarmed roots and pooled cells under memory pressure through JavaScript's release signal", () => {
    const swift = read(join(root, "ios/FlyckList.swift"));
    expect(swift).toContain("UIApplication.didReceiveMemoryWarningNotification");
    const release = swift.slice(swift.indexOf("private func releaseSpares("));
    // index -1 releases the cell's React content; without it a dropped root leaks its portal.
    expect(release).toMatch(
      /createdByType\[type\][\s\S]*?renderer\.callSync\(\(spare\.cellId, spare\.container, "", -1\)\)/,
    );
    expect(swift).toMatch(
      /func memoryWarning\(\) \{[\s\S]*?releaseSpares\(keeping: 0\)[\s\S]*?onMemoryPressure\?\.callSync\(2\)/,
    );
    // Prewarming reads the capped target, so a scale below 1 or a recent warning holds it back.
    expect(swift).toContain("guard !prewarmQueued, prewarmTarget > 0, renderer != nil");

    const kotlin = read(join(kotlinDir, "FlyckList.kt"));
    expect(kotlin).toContain("registerComponentCallbacks(memoryCallbacks)");
    expect(kotlin).toContain("unregisterComponentCallbacks(memoryCallbacks)");
    expect(kotlin).toMatch(
      /private fun trimMemory\(level: Int\) \{[\s\S]*?renderAhead\.drop\(\)[\s\S]*?pool\.trim\(\)/,
    );
    // Trimmed cells go through the dropped list, whose release calls JavaScript with index -1.
    expect(kotlin).toMatch(/fun trim\(\) \{[\s\S]*?dropped\.add\(holder\)[\s\S]*?handler\.post\(releaseDropped\)/);
  });

  it("render ahead on Android within the current refresh rate's budget, scaled by pressure", () => {
    const kotlin = read(join(kotlinDir, "RenderAhead.kt"));
    // Read per frame, not once at construction: a display switching 120 -> 60 Hz doubles the budget.
    expect(kotlin).toMatch(/private fun work\(frameTime: Long\) \{[\s\S]*?val frameNanos = frameNanos\(\)/);
    expect(kotlin).not.toMatch(/private val frameNanos/);
    // Moves can be coalesced while work is pending. Only the next vsync measures a single frame.
    expect(kotlin).toMatch(/lastFrameTime = frameTime[\s\S]*?postFrameCallback\(sampleNextFrame\)/);
    expect(kotlin).toMatch(/val sampleNextFrame = Choreographer.FrameCallback [^{]*\{[^}]*frameTime - lastFrameTime/);
    expect(kotlin).toContain("* scale * backoff");
    expect(kotlin).toMatch(/var scale = 1\.0\s+set\(value\) \{[\s\S]*?if \(field == 0\.0\) drop\(\)/);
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

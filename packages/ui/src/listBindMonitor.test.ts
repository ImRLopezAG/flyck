import { describe, expect, it } from "vite-plus/test";
import { createBindMonitor, frameBudgetMs, type BindSample } from "./listBindMonitor";

function setup(rate: number | undefined = 60) {
  const warnings: string[] = [];
  let refreshRate: number | undefined = rate;
  const monitor = createBindMonitor({
    refreshRate: () => refreshRate,
    warn: (message) => warnings.push(message),
    displayType: (type) => type.replace(/^t:/, ""),
  });
  let index = 0;
  const bind = (durationMs: number, extra: Partial<BindSample> = {}) =>
    monitor.record({ type: "t:photo", index: index++, durationMs, created: false, ...extra });
  return { monitor, warnings, bind, setRate: (next: number | undefined) => (refreshRate = next) };
}

describe("frameBudgetMs", () => {
  it("follows the refresh rate and falls back to 60 Hz", () => {
    expect(frameBudgetMs(60).budget).toBeCloseTo(16.67, 2);
    expect(frameBudgetMs(120).budget).toBeCloseTo(8.33, 2);
    expect(frameBudgetMs(undefined).rate).toBe(60);
    expect(frameBudgetMs(0).rate).toBe(60);
    expect(frameBudgetMs(Number.NaN).rate).toBe(60);
  });
});

describe("createBindMonitor", () => {
  it("does not count binds that created native views, the first of a type included", () => {
    const { monitor, warnings, bind } = setup();
    for (let i = 0; i < 10; i++) bind(40, { created: true });
    expect(warnings).toEqual([]);
    expect(monitor.summary("t:photo")).toEqual({ firstBindMs: 40, created: 10, counted: 0, slowInWindow: 0 });
  });

  it("uses the display's frame budget: 12 ms binds are slow at 120 Hz, not at 60 Hz", () => {
    const at60 = setup(60);
    for (let i = 0; i < 20; i++) at60.bind(12);
    expect(at60.warnings).toEqual([]);

    const at120 = setup(120);
    for (let i = 0; i < 5; i++) at120.bind(12);
    expect(at120.warnings).toHaveLength(1);
    expect(at120.warnings[0]).toContain("over 8.3 ms, the frame budget at 120 Hz");
  });

  it("reads the refresh rate when a bind may be slow, so a mode change applies", () => {
    const { warnings, bind, setRate } = setup(60);
    for (let i = 0; i < 4; i++) bind(12);
    setRate(120);
    bind(12);
    // The four earlier binds were judged at 60 Hz, so only one is slow.
    expect(warnings).toEqual([]);
    for (let i = 0; i < 4; i++) bind(12);
    expect(warnings).toHaveLength(1);
  });

  it("warns on N slow binds within the last M, and names what it measured", () => {
    const { warnings, bind } = setup(60);
    bind(5, { created: true });
    for (let i = 0; i < 4; i++) bind(20);
    expect(warnings).toEqual([]);
    bind(30);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /^\[List\] 5 of the last 5 binds of row type "photo" took over 16\.7 ms, the frame budget at 60 Hz \(slowest 30\.0 ms, at index 5\)\./,
    );
    expect(warnings[0]).toContain("the 1 that created a row's native views");
  });

  it("forgets slow binds that left the window: fast binds reset the pattern", () => {
    const { warnings, bind } = setup(60);
    for (let round = 0; round < 10; round++) {
      for (let i = 0; i < 4; i++) bind(20);
      for (let i = 0; i < 17; i++) bind(2);
    }
    expect(warnings).toEqual([]);
  });

  it("counts slow binds anywhere in the window, not only in a row", () => {
    const { warnings, bind } = setup(60);
    for (let i = 0; i < 5; i++) {
      bind(20);
      bind(2);
      bind(2);
    }
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("5 of the last 13 binds");
  });

  it("warns once per row type, and keeps types apart", () => {
    const { monitor, warnings } = setup(60);
    for (let i = 0; i < 30; i++) monitor.record({ type: "t:text", index: i, durationMs: 20, created: false });
    for (let i = 0; i < 4; i++) monitor.record({ type: "t:voice", index: i, durationMs: 20, created: false });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('row type "text"');
  });
});

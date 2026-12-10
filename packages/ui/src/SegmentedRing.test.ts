import { describe, expect, it } from "vite-plus/test";
import { ringTiles } from "./SegmentedRing";

describe("ringTiles", () => {
  it("draws nothing for no stories", () => {
    expect(ringTiles(0, 56, 2.5)).toEqual([]);
  });

  it("lays every bar on the ring's radius, one run per story", () => {
    const size = 56;
    const thickness = 2.5;
    const tiles = ringTiles(3, size, thickness);
    expect(new Set(tiles.map((tile) => tile.segment))).toEqual(new Set([0, 1, 2]));
    const radius = (size - thickness) / 2;
    for (const tile of tiles) {
      expect(Math.hypot(tile.x - size / 2, tile.y - size / 2)).toBeCloseTo(radius, 5);
    }
  });

  it("starts the first arc just after twelve o'clock and leaves a gap between arcs", () => {
    const tiles = ringTiles(2, 56, 2.5, 10);
    const first = tiles.find((tile) => tile.segment === 0)!;
    // Twelve o'clock is -90°; the bar is turned to the tangent, +90°.
    expect(first.angle - 90).toBeCloseTo(-85, 5);
    const lastOfFirst = tiles.filter((tile) => tile.segment === 0).at(-1)!;
    const firstOfSecond = tiles.find((tile) => tile.segment === 1)!;
    expect(firstOfSecond.angle - lastOfFirst.angle).toBeCloseTo(10, 5);
  });
});

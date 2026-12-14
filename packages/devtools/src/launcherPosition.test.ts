import { expect, it } from "vite-plus/test";
import { center, decodePosition, initialPosition, place } from "./launcherPosition";
const screen = { left: 10, right: 390, top: 44, bottom: 780 };
it.each([
  ["left", 34, 400, 16, 400],
  ["right", 366, 400, 385, 400],
  ["top", 200, 68, 200, 47],
  ["bottom", 200, 756, 200, 775],
] as const)("docks and hides against the %s safe edge", (edge, x, y, hx, hy) => {
  const dock = place({ x, y }, screen);
  expect(dock.edge).toBe(edge);
  expect(dock.hidden).toBeFalsy();
  const tab = place({ x: hx, y: hy }, screen);
  expect(tab).toMatchObject({ edge, hidden: true });
  expect(center(tab, screen)).toEqual(center(dock, screen));
  expect(decodePosition(JSON.stringify(tab))).toEqual(tab);
});
it("pins corners and preserves the relative position after rotation", () => {
  const rotated = { left: 44, right: 800, top: 0, bottom: 380 };
  expect(center(place({ x: 40, y: 745 }, screen), rotated)).toEqual({ x: 68, y: 356 });
  expect(center(place({ x: 200, y: 412 }, screen), rotated)).toEqual({ x: 422, y: 190 });
});
it("recovers from invalid preferences and never hides on momentum alone", () => {
  for (const raw of ["null", "{", "{}", '{"x":1,"y":"2"}']) expect(decodePosition(raw)).toEqual(initialPosition);
  expect(decodePosition('{"edge":"invalid","hidden":true,"x":-1,"y":4}')).toEqual({
    x: 0,
    y: 1,
    edge: undefined,
    hidden: false,
  });
  expect(place({ x: 600, y: 412 }, screen, false)).toEqual({ x: 1, y: 0.5 });
});

export type Point = { x: number; y: number };
export type Bounds = { left: number; right: number; top: number; bottom: number };
export type Edge = keyof Bounds;
export type Position = Point & { edge?: Edge; hidden?: boolean };
export const initialPosition: Position = { x: 1, y: 0.45 };
export const diameter = 48;
const radius = diameter / 2;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const edges: Edge[] = ["left", "right", "top", "bottom"];

export function decodePosition(raw: string): Position {
  try {
    const p = JSON.parse(raw);
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const edge = edges.find((e) => e === p.edge);
      return { x: clamp(p.x), y: clamp(p.y), edge, hidden: !!edge && p.hidden === true };
    }
  } catch {
    /* Discard invalid preferences after an upgrade. */
  }
  return initialPosition;
}

// Coordinates are fractions of the available travel, never device pixels.
export function center(p: Position, b: Bounds): Point {
  const x = b.left + radius + Math.max(0, b.right - b.left - diameter) * p.x;
  const y = b.top + radius + Math.max(0, b.bottom - b.top - diameter) * p.y;
  return {
    x: p.edge === "left" ? b.left + radius : p.edge === "right" ? b.right - radius : x,
    y: p.edge === "top" ? b.top + radius : p.edge === "bottom" ? b.bottom - radius : y,
  };
}

export function place(point: Point, b: Bounds, allowDock = true): Position {
  const { x, y } = point;
  const distances = { left: x - b.left, right: b.right - x, top: y - b.top, bottom: b.bottom - y };
  const nearest = edges.reduce((a, c) => (distances[a] <= distances[c] ? a : c));
  const distance = distances[nearest];
  const position = {
    x: clamp((x - b.left - radius) / Math.max(1, b.right - b.left - diameter)),
    y: clamp((y - b.top - radius) / Math.max(1, b.bottom - b.top - diameter)),
  };
  // Touch input ends at the display boundary. Preview the tab just before it.
  if (allowDock && distance <= 10) return { ...position, edge: nearest, hidden: true };
  if (
    Math.min(distances.left, distances.right) <= radius + 14 &&
    Math.min(distances.top, distances.bottom) <= radius + 14
  )
    return { x: distances.left < distances.right ? 0 : 1, y: distances.top < distances.bottom ? 0 : 1 };
  if (allowDock && distance <= radius + 3) return { ...position, edge: nearest };
  return position;
}

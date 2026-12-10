import { View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { useMemo, type ReactNode } from "react";

/** One short bar of a ring: its centre, its length and the angle it is turned to. */
export interface RingTile {
  /** The segment it belongs to. */
  segment: number;
  x: number;
  y: number;
  length: number;
  /** Degrees, clockwise from three o'clock; the bar lies along the tangent. */
  angle: number;
}

/**
 * The bars that draw a ring of `count` arcs around a circle `size` wide, with `gap` degrees
 * between arcs. Each arc is laid from overlapping round dots, so it needs no path drawing; the
 * first arc starts at twelve o'clock, as story rings do. One arc is a full circle with no gap.
 */
export function ringTiles(count: number, size: number, thickness: number, gap = 8): RingTile[] {
  if (count <= 0) return [];
  const radius = (size - thickness) / 2;
  const gapDegrees = count === 1 ? 0 : gap;
  const sweep = 360 / count - gapDegrees;
  // Round dots half a ring-width apart overlap into a smooth arc, whatever the view's rotation.
  const step = ((thickness * 0.5) / (Math.PI * 2 * radius)) * 360;
  const length = thickness;
  const tiles: RingTile[] = [];
  for (let segment = 0; segment < count; segment++) {
    const start = -90 + segment * (360 / count) + gapDegrees / 2;
    const bars = Math.max(1, Math.round(sweep / step));
    for (let bar = 0; bar <= bars; bar++) {
      const angle = start + (sweep * bar) / bars;
      const radians = (angle * Math.PI) / 180;
      tiles.push({
        segment,
        x: size / 2 + radius * Math.cos(radians),
        y: size / 2 + radius * Math.sin(radians),
        length,
        angle: angle + 90,
      });
    }
  }
  return tiles;
}

/** Props for a {@link SegmentedRing}. */
export type SegmentedRingProps = Omit<SharedViewProps, "children"> & {
  /** The ring's outer width and height. */
  size: number;
  /** One entry per arc: `true` draws it in `seenColor`, `false` in `color`. */
  segments: readonly boolean[];
  /** Unseen arcs; the accent. */
  color: ColorValue;
  /** Seen arcs; a grey. */
  seenColor: ColorValue;
  /** The ring's width; 2.5 by default. */
  thickness?: number;
  /** Degrees between arcs; 8 by default. */
  gap?: number;
  /** Drawn in the middle, such as an avatar a few points smaller than `size`. */
  children?: ReactNode;
};

/**
 * A ring of arcs around an avatar, one per story: unseen arcs in the accent and seen ones grey,
 * as messengers draw a contact's status updates. A single unseen or seen story is a plain ring.
 */
export function SegmentedRing({
  size,
  segments,
  color,
  seenColor,
  thickness = 2.5,
  gap = 8,
  children,
  layout,
  ...view
}: SegmentedRingProps): ReactNode {
  const count = segments.length;
  const tiles = useMemo(() => (count > 1 ? ringTiles(count, size, thickness, gap) : []), [count, size, thickness, gap]);
  const box = { width: size, height: size, alignItems: "center", justifyContent: "center", ...layout } as const;
  if (count <= 1) {
    const ring = count === 0 ? undefined : segments[0] ? seenColor : color;
    return (
      <View
        {...view}
        layout={{ ...box, borderWidth: ring === undefined ? 0 : thickness }}
        style={{ cornerRadius: size / 2, ...(ring === undefined ? {} : { borderColor: ring }) }}
      >
        {children}
      </View>
    );
  }
  return (
    <View {...view} layout={box}>
      {tiles.map((tile, index) => (
        <View
          key={index}
          layout={{
            position: "absolute",
            // Every dot sits at the centre and moves out with a transform, which, unlike layout
            // offsets, isn't rounded to the pixel grid: rounded dots bunch up and leave gaps.
            left: size / 2 - tile.length / 2,
            top: size / 2 - thickness / 2,
            width: tile.length,
            height: thickness,
          }}
          style={{
            background: segments[tile.segment] ? seenColor : color,
            cornerRadius: thickness / 2,
            translateX: tile.x - size / 2,
            translateY: tile.y - size / 2,
          }}
        />
      ))}
      {children}
    </View>
  );
}

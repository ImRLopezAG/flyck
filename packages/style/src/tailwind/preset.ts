/**
 * Variants and utilities Nitro UI apps get on top of Tailwind's own: per-platform variants resolved at
 * build time, and safe-area spacing in the style of tailwindcss-safe-area.
 */
const SIDES = {
  "": ["top", "right", "bottom", "left"],
  x: ["right", "left"],
  y: ["top", "bottom"],
  t: ["top"],
  r: ["right"],
  b: ["bottom"],
  l: ["left"],
} as const;

const env = (side: string) => `env(safe-area-inset-${side})`;

function spacing(prefix: "p" | "m", property: "padding" | "margin") {
  return Object.entries(SIDES).flatMap(([suffix, sides]) => {
    const name = `${prefix}${suffix}-safe`;
    const decls = (value: (side: string) => string) =>
      sides.map((side) => `${property}-${side}: ${value(side)};`).join(" ");
    return [
      `@utility ${name} { ${decls(env)} }`,
      `@utility ${name}-or-* { ${decls((side) => `max(${env(side)}, --spacing(--value(integer, number)))`)} }`,
      `@utility ${name}-offset-* { ${decls((side) => `calc(${env(side)} + --spacing(--value(integer, number)))`)} }`,
    ];
  });
}

const insets = (["top", "right", "bottom", "left"] as const).flatMap((side) => [
  `@utility ${side}-safe { ${side}: ${env(side)}; }`,
  `@utility ${side}-safe-or-* { ${side}: max(${env(side)}, --spacing(--value(integer, number))); }`,
  `@utility ${side}-safe-offset-* { ${side}: calc(${env(side)} + --spacing(--value(integer, number))); }`,
]);

export const PRESET = [
  "@custom-variant ios (@media (nitro-platform: ios));",
  "@custom-variant android (@media (nitro-platform: android));",
  ...spacing("p", "padding"),
  ...spacing("m", "margin"),
  ...insets,
].join("\n");

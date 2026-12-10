// Writes two fixture apps with the same 200 components, styled with Tailwind and with StyleX.
// 20 files of 10 components each. Per file: 4 static views, 2 static texts, 2 conditional views
// (dark:, active: plus a breakpoint) and 2 composed at runtime (cn()/cva or style={} against
// stylex.props() with a condition, a variant lookup or a dynamic argument).
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const FILES = 20;
export const PER_FILE = 10;

const hex = (i: number, salt: number) =>
  `#${(((i + 1) * 2654435761 + salt * 40503) >>> 8).toString(16).padStart(6, "0").slice(-6)}`;
const RADII = [4, 6, 8, 12, 16];

/** Style recipe of component `i`, which both front ends express. */
function recipe(i: number) {
  return {
    pad: 1 + (i % 8),
    gap: 1 + (i % 4),
    radius: RADII[i % RADII.length]!,
    bg: hex(i, 1),
    bg2: hex(i, 2),
    fg: hex(i, 3),
    font: 12 + (i % 6) * 2,
  };
}

function tailwindFile(k: number): string {
  const lines = [
    `import { Text, View } from "nitro-ui-renderer";`,
    `import { cn } from "@flyck/style";`,
    `import { cva } from "class-variance-authority";`,
    ``,
  ];
  const names: string[] = [];
  for (let j = 0; j < PER_FILE; j++) {
    const i = k * PER_FILE + j;
    const r = recipe(i);
    const name = `C${i}`;
    names.push(name);
    if (j < 4) {
      lines.push(
        `export const ${name} = () => <View className="p-${r.pad} rounded-[${r.radius}px] bg-[${r.bg}] flex-row gap-${r.gap}" />;`,
      );
    } else if (j < 6) {
      lines.push(
        `export const ${name} = () => <Text className="text-[${r.font}px] font-semibold text-[${r.fg}]">Label ${i}</Text>;`,
      );
    } else if (j === 6) {
      lines.push(`export const ${name} = () => <View className="p-4 bg-[${r.bg}] dark:bg-[${r.bg2}]" />;`);
    } else if (j === 7) {
      lines.push(
        `export const ${name} = () => <View className="p-${r.pad} rounded-[12px] active:opacity-80 md:p-8" />;`,
      );
    } else if (j === 8) {
      lines.push(
        `export const ${name} = ({ active }: P) => <View className={cn("p-${r.pad} rounded-[8px] bg-[${r.bg}]", active && "bg-[${r.bg2}] opacity-80")} />;`,
      );
    } else if (k % 2 === 0) {
      lines.push(
        `const v${i} = cva("p-${r.pad} rounded-[${r.radius}px] bg-[${r.bg}]", { variants: { size: { sm: "p-2", lg: "p-8" } } });`,
        `export const ${name} = ({ size }: P) => <View className={v${i}({ size })} />;`,
      );
    } else {
      lines.push(
        `export const ${name} = ({ width }: P) => <View className="p-${r.pad} bg-[${r.bg}]" style={{ width }} />;`,
      );
    }
  }
  return [...lines, ...screen(k, names)].join("\n");
}

function stylexFile(k: number): string {
  const styles: string[] = [];
  const components: string[] = [];
  const names: string[] = [];
  let variants = "";
  for (let j = 0; j < PER_FILE; j++) {
    const i = k * PER_FILE + j;
    const r = recipe(i);
    const name = `C${i}`;
    names.push(name);
    if (j < 4) {
      styles.push(
        `  c${i}: { padding: ${r.pad * 4}, borderRadius: ${r.radius}, backgroundColor: "${r.bg}", flexDirection: "row", gap: ${r.gap * 4} },`,
      );
      components.push(`export const ${name} = () => <View {...stylex.props(s.c${i})} />;`);
    } else if (j < 6) {
      styles.push(`  c${i}: { fontSize: ${r.font}, fontWeight: 600, color: "${r.fg}" },`);
      components.push(`export const ${name} = () => <Text {...stylex.props(s.c${i})}>Label ${i}</Text>;`);
    } else if (j === 6) {
      styles.push(
        `  c${i}: { padding: 16, backgroundColor: { default: "${r.bg}", "@media (prefers-color-scheme: dark)": "${r.bg2}" } },`,
      );
      components.push(`export const ${name} = () => <View {...stylex.props(s.c${i})} />;`);
    } else if (j === 7) {
      styles.push(
        `  c${i}: { padding: { default: ${r.pad * 4}, "@media (min-width: 768px)": 32 }, borderRadius: 12, opacity: { default: null, ":active": 0.8 } },`,
      );
      components.push(`export const ${name} = () => <View {...stylex.props(s.c${i})} />;`);
    } else if (j === 8) {
      styles.push(
        `  c${i}: { padding: ${r.pad * 4}, borderRadius: 8, backgroundColor: "${r.bg}" },`,
        `  c${i}on: { backgroundColor: "${r.bg2}", opacity: 0.8 },`,
      );
      components.push(
        `export const ${name} = ({ active }: P) => <View {...stylex.props(s.c${i}, active && s.c${i}on)} />;`,
      );
    } else if (k % 2 === 0) {
      styles.push(`  c${i}: { padding: ${r.pad * 4}, borderRadius: ${r.radius}, backgroundColor: "${r.bg}" },`);
      variants = `const size${i} = stylex.create({ sm: { padding: 8 }, lg: { padding: 32 } });`;
      components.push(
        `export const ${name} = ({ size }: P) => <View {...stylex.props(s.c${i}, size${i}[size ?? "sm"])} />;`,
      );
    } else {
      styles.push(
        `  c${i}: { padding: ${r.pad * 4}, backgroundColor: "${r.bg}" },`,
        `  w${i}: (width: number) => ({ width }),`,
      );
      components.push(
        `export const ${name} = ({ width }: P) => <View {...stylex.props(s.c${i}, s.w${i}(width ?? 100))} />;`,
      );
    }
  }
  return [
    `import { Text, View } from "nitro-ui-renderer";`,
    `import { stylex } from "@flyck/style";`,
    ``,
    `const s = stylex.create({`,
    ...styles,
    `});`,
    variants,
    ...components,
    ...screen(k, names),
  ].join("\n");
}

function screen(k: number, names: string[]) {
  return [
    ``,
    `type P = { active?: boolean; size?: "sm" | "lg"; width?: number };`,
    `export function Screen${k}(props: P) {`,
    `  return <View>{[${names.map((name) => `<${name} key="${name}" {...props} />`).join(", ")}]}</View>;`,
    `}`,
    ``,
  ];
}

function app(prefix: string) {
  const imports = Array.from({ length: FILES }, (_, k) => `import { Screen${k} } from "./screen${k}";`);
  return [
    `import { View } from "nitro-ui-renderer";`,
    ...imports,
    `export * from "./all";`,
    `type P = { active?: boolean; size?: "sm" | "lg"; width?: number };`,
    `export function App(props: P) {`,
    `  return <View>{[${Array.from({ length: FILES }, (_, k) => `<Screen${k} key="${k}" {...props} />`).join(", ")}]}</View>;`,
    `}`,
    `// ${prefix}`,
  ].join("\n");
}

const all = () => Array.from({ length: FILES }, (_, k) => `export * from "./screen${k}";`).join("\n");

/** Writes `<root>/tw` and `<root>/sx`; returns their roots. */
export async function writeFixtures(root: string) {
  const tw = join(root, "tw");
  const sx = join(root, "sx");
  for (const [dir, file] of [
    [tw, tailwindFile],
    [sx, stylexFile],
  ] as const) {
    await mkdir(join(dir, "src"), { recursive: true });
    for (let k = 0; k < FILES; k++) await writeFile(join(dir, "src", `screen${k}.tsx`), file(k));
    await writeFile(join(dir, "src", "all.ts"), all());
    await writeFile(join(dir, "src", "App.tsx"), app(dir === tw ? "tailwind" : "stylex"));
  }
  await writeFile(join(tw, "src", "global.css"), `@import "tailwindcss";\n`);
  return { tw, sx };
}

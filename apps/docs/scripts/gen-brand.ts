// Rasterises assets/brand/*.svg into the docs favicon set and the OG image.
// Run: bun apps/docs/scripts/gen-brand.ts
import { Resvg } from "@resvg/resvg-js";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const brand = join(root, "assets/brand");
const pub = join(root, "apps/docs/public");
const mark = readFileSync(join(brand, "mark.svg"), "utf8");

const png = (svg: string, width: number) =>
  new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: true } }).render().asPng();

// Apple touch icons get no transparency: drop the rounded corners, iOS masks its own.
const square = mark.replace('rx="8"', 'rx="0"');

copyFileSync(join(brand, "mark.svg"), join(pub, "favicon.svg"));
writeFileSync(join(pub, "apple-touch-icon.png"), png(square, 180));
writeFileSync(join(pub, "icon-192.png"), png(mark, 192));
writeFileSync(join(pub, "icon-512.png"), png(mark, 512));
// Maskable: full-bleed tile, glyph shrunk into the 80% safe zone.
const glyph = mark.replace(/<svg[^>]*>|<\/svg>|<rect[^>]*\/>/g, "");
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ea580c"/><g transform="translate(3.2 3.2) scale(.8)">${glyph}</g></svg>`;
writeFileSync(join(pub, "icon-maskable-512.png"), png(maskable, 512));
const og = png(readFileSync(join(brand, "og.svg"), "utf8"), 1200);
writeFileSync(join(brand, "og.png"), og);
writeFileSync(join(pub, "og.png"), og);

// favicon.ico: an ICONDIR with PNG-encoded 16/32/48 entries.
const sizes = [16, 32, 48];
const images = sizes.map((s) => png(mark, s));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(s, e);
  header.writeUInt8(s, e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(images[i]!.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += images[i]!.length;
});
writeFileSync(join(pub, "favicon.ico"), Buffer.concat([header, ...images]));
console.log("brand assets written");

// DevTools ships independently of the docs site and may run without a network connection.
writeFileSync(
  join(root, "packages/devtools/src/mark.ts"),
  [
    "// Generated from assets/brand/mark.svg by apps/docs/scripts/gen-brand.ts.",
    'export const markPng =\n  "' + Buffer.from(png(mark, 144)).toString("hex") + '";',
    'export const markUrl =\n  "data:image/svg+xml;base64,' + Buffer.from(mark).toString("base64") + '";',
    "",
  ].join("\n"),
);

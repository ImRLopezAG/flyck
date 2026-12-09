// Writes the app's artwork into public/: procedurally drawn photos, the chat wallpaper, a few
// generic voice-note waveforms, the bubble tails and the bar icons. None of it is derived from the
// messages. The output is committed; rerun after changing this script.
// Run: bun scripts/generate-assets.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { PHOTOS } from "./generate-messages";

const root = join(import.meta.dir, "..", "public");

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function write(path: string, data: string | Uint8Array) {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
}

// ---------- PNG ----------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** Encodes 8-bit RGB pixels as a PNG. Every row uses the "Up" filter, which suits smooth gradients. */
function png(width: number, height: number, rgb: Uint8Array) {
  const stride = width * 3;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 2;
    for (let x = 0; x < stride; x++) {
      const above = y === 0 ? 0 : rgb[(y - 1) * stride + x]!;
      raw[y * (stride + 1) + 1 + x] = (rgb[y * stride + x]! - above) & 0xff;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

type Color = [number, number, number];
const mix = (a: Color, b: Color, t: number): Color => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const hex = (value: string): Color => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Color;

// Each palette: sky top, sky bottom, sun, far ridge, near ridge, water.
const PALETTES = [
  ["#1d2b64", "#f8cdda", "#fff3c4", "#6d5a8e", "#2e2346", "#3a4a7a"],
  ["#87ceeb", "#e0f6ff", "#fffbe0", "#7fa37a", "#3f6b48", "#5a9bb8"],
  ["#ff7e5f", "#feb47b", "#fff1c1", "#a4507a", "#4b2142", "#c0626b"],
  ["#0f2027", "#2c5364", "#e8f1f2", "#25414d", "#0c1a20", "#1b3540"],
  ["#c9d6ff", "#e2e2e2", "#ffffff", "#9aa5c4", "#5d6788", "#aab6d6"],
  ["#f2994a", "#f2c94c", "#fff8dc", "#b5651d", "#5c3317", "#d9a441"],
].map((palette) => palette.map(hex) as [Color, Color, Color, Color, Color, Color]);

/** A landscape: graded sky, a sun, two ridges of summed sines and, on some, a lake that mirrors the sky. */
function landscape(index: number, width: number, height: number) {
  const rand = random(100 + index);
  const [skyTop, skyBottom, sun, far, near, water] = PALETTES[index % PALETTES.length]!;
  const waves = (amplitude: number, base: number) => {
    const terms = Array.from({ length: 4 }, (_, k) => ({
      frequency: (k + 1) * (1 + rand() * 2),
      phase: rand() * Math.PI * 2,
      amplitude: amplitude / (k + 1),
    }));
    return (x: number) =>
      base +
      terms.reduce(
        (sum, term) => sum + term.amplitude * Math.sin((x / width) * term.frequency * Math.PI * 2 + term.phase),
        0,
      );
  };
  const lake = index % 2 === 0;
  const horizon = height * (lake ? 0.68 : 0.78);
  const farRidge = waves(height * 0.06, height * 0.5);
  const nearRidge = waves(height * 0.05, height * 0.62);
  const sunX = width * (0.25 + rand() * 0.5);
  const sunY = height * (0.22 + rand() * 0.18);
  const sunRadius = width * (0.06 + rand() * 0.05);
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const skyY = lake && y > horizon ? 2 * horizon - y : y;
      let color = mix(skyTop, skyBottom, Math.min(1, skyY / horizon));
      const distance = Math.hypot(x - sunX, skyY - sunY);
      if (distance < sunRadius * 2.4) color = mix(color, sun, Math.max(0, 1 - distance / (sunRadius * 2.4)) ** 2 * 0.6);
      if (distance < sunRadius) color = sun;
      if (skyY > farRidge(x)) color = mix(far, skyBottom, 0.15);
      if (skyY > nearRidge(x)) color = near;
      if (lake && y > horizon) color = mix(color, water, 0.45 + 0.1 * Math.sin(y * 0.9));
      else if (y > horizon) color = mix(near, [0, 0, 0], ((y - horizon) / (height - horizon)) * 0.35);
      const offset = (y * width + x) * 3;
      rgb[offset] = color[0];
      rgb[offset + 1] = color[1];
      rgb[offset + 2] = color[2];
    }
  }
  return png(width, height, rgb);
}

for (const [index, photo] of PHOTOS.entries()) {
  write(`photos/${photo.file}`, landscape(index, photo.width, photo.height));
}

// ---------- vectors ----------
const svg = (width: number, height: number, body: string, extra = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${extra}>${body}</svg>\n`;

// Wallpaper: faint line doodles (dots, rings, crosses, waves, chat bubbles, leaves) on warm paper.
{
  const rand = random(7);
  const shapes = [
    (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.2"/>`,
    (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="6"/>`,
    (x: number, y: number) => `<path d="M${x - 5} ${y}h10M${x} ${y - 5}v10"/>`,
    (x: number, y: number) => `<path d="M${x - 9} ${y}q4.5 -6 9 0t9 0"/>`,
    (x: number, y: number) => `<path d="M${x - 8} ${y - 6}h16v10h-10l-4 4v-4h-2z"/>`,
    (x: number, y: number) =>
      `<path d="M${x - 7} ${y + 6}C${x - 7} ${y - 4} ${x} ${y - 8} ${x + 7} ${y - 8}C${x + 7} ${y} ${x} ${y + 6} ${x - 7} ${y + 6}z"/>`,
  ];
  const cells: string[] = [];
  for (let y = 18; y < 900; y += 44) {
    for (let x = (y / 44) % 2 < 1 ? 18 : 40; x < 420; x += 44) {
      cells.push(pick(rand, shapes)(Math.round(x + rand() * 8), Math.round(y + rand() * 8)));
    }
  }
  write(
    "chat/wallpaper.svg",
    svg(
      420,
      900,
      `<rect width="420" height="900" fill="#ECE5DA"/><g fill="none" stroke="#DED4C5" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${cells.join("")}</g>`,
    ),
  );
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)]!;
}

// Waveforms: six generic shapes, tinted at runtime. A voice note picks one by id.
{
  const rand = random(11);
  for (let variant = 0; variant < 6; variant++) {
    let level = 0.3;
    const bars = Array.from({ length: 30 }, (_, i) => {
      level = Math.min(1, Math.max(0.12, level + (rand() - 0.5) * 0.5));
      const height = Math.round(4 + level * 22);
      return `<rect x="${i * 5.6}" y="${(28 - height) / 2}" width="3" height="${height}" rx="1.5"/>`;
    }).join("");
    write(`chat/wave_${variant}.svg`, svg(168, 28, bars, ' fill="#000000"'));
  }
}

// Bubble tails: a small curved hook on the bubble's top corner.
write("chat/tail_in.svg", svg(8, 13, '<path d="M8 0H0C1.5 3 4.5 7 8 13Z" fill="#000000"/>'));
write("chat/tail_out.svg", svg(8, 13, '<path d="M0 0H8C6.5 3 3.5 7 0 13Z" fill="#000000"/>'));

// Bar icons: Lucide (ISC, see public/icons/LICENSE), drawn in black and tinted at runtime.
const STROKE = ' fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICONS: Record<string, string> = {
  back: '<path d="m15 18-6-6 6-6"/>',
  video:
    '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  phone:
    '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  sticker:
    '<path d="M15 10V9"/><path d="M16.472 15a6 6 0 0 1-8.943 0"/><path d="M9 10V9"/><circle cx="12" cy="12" r="10"/>',
  camera:
    '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>',
  mic: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
  send: '<path d="M22 12H6"/><path d="M3.1 5.43a1 1 0 0 1 1.28-1.35l17 7a1 1 0 0 1 0 1.84l-17 7a1 1 0 0 1-1.28-1.35l2.5-5.28a3 3 0 0 0 0-2.58z"/>',
  ticks: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
  // A message waiting in the outbox, and one the server refused.
  clock: '<path d="M12 6v6l4 2"/><circle cx="12" cy="12" r="10"/>',
  alert:
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
};
for (const [name, body] of Object.entries(ICONS)) write(`icons/${name}.svg`, svg(24, 24, body, STROKE));
// Play is filled, so it reads at the waveform's size.
write(
  "icons/play.svg",
  svg(
    24,
    24,
    '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="#000000"/>',
  ),
);

console.log(
  `chat-bench: wrote ${PHOTOS.length} photos, the wallpaper, 6 waveforms, 2 tails and ${Object.keys(ICONS).length + 1} icons`,
);

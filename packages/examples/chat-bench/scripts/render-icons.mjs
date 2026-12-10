// The source of the example app's icon. The shape list becomes an SVG and a PNG for each slot,
// both from the same polygons, so they always match. Uses only node:zlib, no image library.
// Regenerate after editing a shape: `node packages/examples/chat-bench/scripts/render-icons.mjs packages/examples`.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function rrect(x, y, w, h, r) {
  const pts = [];
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= 12; i++) {
      const a = a0 + (i / 12) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  return pts;
}
// role: main | accent | hole. A shape is { role, polys: [[x,y]...][] } in a 1024 canvas.
const S = (role, ...polys) => ({ role, polys });
const APPS = {
  // Flyck Chat (chat-bench): a speech bubble with a tail and two lines of text, on the app's teal.
  "chat-bench": {
    bg: "#1f9d8b",
    main: "#ffffff",
    accent: "#b6efe5",
    dark: ["#3fd1b8", "#b6efe5"],
    shapes: [
      S("main", rrect(232, 262, 560, 420, 140), [
        [312, 600],
        [262, 792],
        [472, 660],
      ]),
      S("hole", rrect(342, 402, 340, 48, 24), rrect(342, 500, 240, 48, 24)),
    ],
    notify: [
      S("main", rrect(232, 262, 560, 420, 140), [
        [312, 600],
        [262, 792],
        [472, 660],
      ]),
      S("hole", rrect(342, 402, 340, 48, 24), rrect(342, 500, 240, 48, 24)),
    ],
  },
};
const NOTIFY = new Set(["chat-bench"]);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Coverage of one shape (nonzero across its polygons) with 4 subrows and exact horizontal spans.
function coverage(polys, size) {
  // Union of the polygons, so winding direction never cuts a seam where two of them overlap.
  if (polys.length > 1) {
    const all = new Float32Array(size * size);
    for (const p of polys) {
      const c = coverage([p], size);
      for (let i = 0; i < all.length; i++) all[i] = 1 - (1 - all[i]) * (1 - c[i]);
    }
    return all;
  }
  const cov = new Float32Array(size * size),
    SUB = 4;
  for (let y = 0; y < size; y++)
    for (let s = 0; s < SUB; s++) {
      const sy = y + (s + 0.5) / SUB,
        xs = [];
      for (const p of polys)
        for (let i = 0; i < p.length; i++) {
          const [x0, y0] = p[i],
            [x1, y1] = p[(i + 1) % p.length];
          if (y0 <= sy !== y1 <= sy) xs.push([x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0), y1 > y0 ? 1 : -1]);
        }
      xs.sort((a, b) => a[0] - b[0]);
      let wind = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        wind += xs[i][1];
        if (wind === 0) continue;
        const a = Math.max(0, xs[i][0]),
          b = Math.min(size, xs[i + 1][0]);
        for (let x = Math.floor(a); x < b; x++) {
          const c = Math.min(b, x + 1) - Math.max(a, x);
          if (c > 0) cov[y * size + x] = Math.min(1, cov[y * size + x] + c / SUB);
        }
      }
    }
  return cov;
}

function png(size, rgba, opaque) {
  const ch = opaque ? 3 : 4,
    raw = Buffer.alloc((size * ch + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let c = 0; c < ch; c++)
        raw[y * (size * ch + 1) + 1 + x * ch + c] = Math.round(rgba[(y * size + x) * 4 + c] * 255);
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = ~0;
    for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  };
  const chunk = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([l, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// variant: { size, bg?: color, colors: {main, accent, hole?}, transform: (pt)=>pt }
function render(app, v) {
  const N = v.size,
    px = new Float32Array(N * N * 4);
  if (v.bg) {
    const [r, g, b] = hex(v.bg);
    for (let i = 0; i < N * N; i++) px.set([r / 255, g / 255, b / 255, 1], i * 4);
  }
  const svg = [];
  let content = [];
  let maskId = 0;
  const masks = [];
  for (const shape of v.shapes ?? app.shapes) {
    const polys = shape.polys.map((p) => p.map(v.transform));
    const d = polys.map((p) => "M" + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") + "Z").join("");
    const cov = coverage(polys, N);
    const color = v.colors[shape.role];
    if (color === null) {
      // erase
      for (let i = 0; i < N * N; i++) px[i * 4 + 3] *= 1 - cov[i];
      masks.push(
        `<mask id="m${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${N}" height="${N}"><rect width="${N}" height="${N}" fill="#fff"/><path d="${d}" fill="#000"/></mask>`,
      );
      content = [`<g mask="url(#m${maskId++})">${content.join("")}</g>`];
      continue;
    }
    const [r, g, b] = hex(color).map((c) => c / 255);
    for (let i = 0; i < N * N; i++) {
      const a = cov[i];
      if (a === 0) continue;
      const da = px[i * 4 + 3],
        oa = a + da * (1 - a);
      for (const [k, c] of [
        [0, r],
        [1, g],
        [2, b],
      ])
        px[i * 4 + k] = (c * a + px[i * 4 + k] * da * (1 - a)) / oa;
      px[i * 4 + 3] = oa;
    }
    content.push(`<path d="${d}" fill="${color}"/>`);
  }
  svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" viewBox="0 0 ${N} ${N}">`);
  if (masks.length) svg.push(`<defs>${masks.join("")}</defs>`);
  if (v.bg) svg.push(`<rect width="${N}" height="${N}" fill="${v.bg}"/>`);
  svg.push(...content, "</svg>\n");
  return { svg: svg.join(""), png: png(N, px, !!v.bg) };
}

const out = process.argv[2];
for (const [name, app] of Object.entries(APPS)) {
  const all = app.shapes.flatMap((s) => s.polys.flat());
  const rmax = Math.max(...all.map(([x, y]) => Math.hypot(x - 512, y - 512)));
  const xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]);
  const bx = [Math.min(...xs), Math.max(...xs)],
    by = [Math.min(...ys), Math.max(...ys)];
  const id = (p) => p;
  // Android: every point inside the 66 dp safe circle of a 108 dp canvas (radius 132 of 432), with margin.
  const adaptive = (size) => {
    const s = (0.22 * size) / rmax;
    return ([x, y]) => [size / 2 + (x - 512) * s, size / 2 + (y - 512) * s];
  };
  // Notification: 24 dp with 2 dp padding -> glyph box fills 20/24 of the canvas.
  const notify = (size) => {
    const pts = (app.notify ?? app.shapes).flatMap((shape) => shape.polys.flat());
    const bx = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
    const by = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
    const span = Math.max(bx[1] - bx[0], by[1] - by[0]),
      s = (size * 20) / 24 / span,
      cx = (bx[0] + bx[1]) / 2,
      cy = (by[0] + by[1]) / 2;
    return ([x, y]) => [size / 2 + (x - cx) * s, size / 2 + (y - cy) * s];
  };
  const variants = {
    icon: { size: 1024, bg: app.bg, colors: { main: app.main, accent: app.accent, hole: app.bg }, transform: id },
    "icon-dark": { size: 1024, colors: { main: app.dark[0], accent: app.dark[1], hole: null }, transform: id },
    "icon-tinted": { size: 1024, colors: { main: "#ffffff", accent: "#8a8a8a", hole: null }, transform: id },
    "android-foreground": {
      size: 432,
      colors: { main: app.main, accent: app.accent, hole: null },
      transform: adaptive(432),
    },
    "android-monochrome": {
      size: 432,
      colors: { main: "#ffffff", accent: "#ffffff", hole: null },
      transform: adaptive(432),
    },
    ...(NOTIFY.has(name)
      ? {
          notification: {
            shapes: app.notify,
            size: 96,
            colors: { main: "#ffffff", accent: "#ffffff", hole: null },
            transform: notify(96),
          },
        }
      : {}),
  };
  const dir = join(out, name, "public/icon");
  mkdirSync(dir, { recursive: true });
  for (const [file, v] of Object.entries(variants)) {
    // Android foreground keeps holes see-through so the background colour shows; on the iOS default they are painted bg.
    const r = render(app, v);
    writeFileSync(join(dir, `${file}.svg`), r.svg);
    writeFileSync(join(dir, `${file}.png`), r.png);
  }
  console.log(name, "rmax", rmax.toFixed(0), "bbox", bx.map(Math.round), by.map(Math.round));
}

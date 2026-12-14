import { readFileSync } from "node:fs";
import { PNG } from "pngjs";

// Compare equally cropped, equally scaled PNGs. Never resample away a layout regression.
export function compare(reference, actual) {
  const a = PNG.sync.read(reference);
  const b = PNG.sync.read(actual);
  if (a.width !== b.width || a.height !== b.height) throw new Error("Different capture dimensions");
  let changed = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let delta = 0;
    for (let channel = i; channel < i + 4; channel++) {
      delta = Math.max(delta, Math.abs(a.data[channel] - b.data[channel]));
    }
    if (delta > 0) changed++;
    maxDelta = Math.max(maxDelta, delta);
  }
  return { pixels: a.width * a.height, changed, maxDelta };
}

if (import.meta.main) {
  const [, , reference, actual] = process.argv;
  if (!reference || !actual) throw new Error("Expected reference.png and actual.png");
  const result = compare(readFileSync(reference), readFileSync(actual));
  console.log(result);
  if (result.changed) process.exitCode = 1;
}

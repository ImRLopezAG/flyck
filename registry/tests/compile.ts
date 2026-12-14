import { mkdtemp, cp, copyFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { rolldown } from "rolldown";
import stylex from "../../packages/style/src/stylex/plugin";
import tailwind from "../../packages/style/src/tailwind/plugin";

export async function compile(engine: "stylex" | "tailwind", platform: "ios" | "android") {
  const root = await mkdtemp(fileURLToPath(new URL("../../packages/style/.fixture-", import.meta.url)));
  try {
    await cp(new URL("../native/", import.meta.url), join(root, "src"), { recursive: true });
    const input = join(root, "src/fixture.tsx");
    await copyFile(new URL("./fixture.tsx", import.meta.url), input);
    await copyFile(new URL(`../${engine}/layout.tsx`, import.meta.url), join(root, "src/layout.tsx"));
    await writeFile(join(root, "src/global.css"), '@import "tailwindcss";');
    const bundle = await rolldown({
      input,
      plugins: (engine === "stylex" ? stylex : tailwind)({ root, platform }),
      external: [/^flyck/, /^nitro-ui-(renderer|core)/, /^react/, /^@flyck/, /packages\/style\/(dist|src)\//],
    });
    try {
      const { output } = await bundle.generate({ format: "cjs" });
      return output[0].code;
    } finally {
      await bundle.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

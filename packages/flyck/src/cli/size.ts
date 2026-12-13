import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, relative } from "node:path";

export const sizeUsage = `Usage: flyck size [artifact] [--json]

Prints what makes up a release build: the JavaScript bundle, each native library, Dex, resources,
fonts and other assets. With no artifact it reads the newest one in dist/release/.

  artifact   An .apk, .aab, .ipa, .app or .xcarchive.
  --json     Print the breakdown as JSON.

For an .aab it also prints the per-ABI download size when bundletool is on PATH or BUNDLETOOL_JAR
points at bundletool-all.jar. For iOS it prints the size of the .app zipped, a rough stand-in for the
App Store download.`;

export type Category = "javascript" | "native" | "dex" | "resources" | "fonts" | "images" | "other" | "metadata";

export type SizeEntry = { path: string; bytes: number; compressed: number };

export type SizeGroup = { category: Category; label: string; bytes: number; compressed: number; files: number };

export type SizeReport = {
  artifact: string;
  kind: "apk" | "aab" | "ipa" | "app";
  bytes: number;
  groups: SizeGroup[];
  download?: { label: string; bytes: number }[];
};

const fontExtensions = new Set([".ttf", ".otf", ".woff", ".woff2"]);
const imageExtensions = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".pdf", ".svg"]);

/** The category and group label for one file inside an artifact. Paths use `/`, relative to the archive or .app. */
export function classify(path: string): { category: Category; label: string } {
  // Debug symbols and the R8 mapping: Play keeps them for crash reports and never sends them to devices.
  if (path.startsWith("BUNDLE-METADATA/") || path.startsWith("META-INF/") || /\.dSYM\//.test(path))
    return { category: "metadata", label: "Build metadata (not shipped)" };
  const inner = path.replace(/^base\//, "").replace(/^Payload\/[^/]+\.app\//, "");
  const name = basename(inner);
  const extension = extname(name).toLowerCase();
  // Android native libraries: lib/<abi>/libX.so, or root/lib in an .aab module.
  const so = /^(?:root\/)?lib\/([^/]+)\/(.+\.so)$/.exec(inner);
  if (so) return { category: "native", label: `${so[2]} (${so[1]})` };
  // iOS: frameworks and the app's own executable.
  const framework = /^Frameworks\/([^/]+)\.(framework|dylib)/.exec(inner);
  if (framework) return { category: "native", label: `${framework[1]}.${framework[2]}` };
  if (
    /^(?:assets\/)?(?:main\.js|[^/]+\.jsbundle|[^/]+\.hbc|index\.android\.bundle|[^/]+\.bundle\.js)$/.test(inner) &&
    !inner.includes("/res/")
  )
    return { category: "javascript", label: `JS bundle (${name})` };
  if (/^(?:dex\/)?classes\d*\.dex$/.test(inner)) return { category: "dex", label: "Dex (Kotlin/Java)" };
  if (fontExtensions.has(extension)) return { category: "fonts", label: "Fonts" };
  if (inner === "resources.arsc" || inner === "resources.pb" || inner.endsWith(".car") || inner.startsWith("res/")) {
    if (imageExtensions.has(extension)) return { category: "images", label: "Images" };
    return { category: "resources", label: inner.endsWith(".car") ? "Asset catalog" : "Resources" };
  }
  if (imageExtensions.has(extension)) return { category: "images", label: "Images" };
  if (/\.lproj\//.test(inner) || extension === ".nib" || extension === ".storyboardc")
    return { category: "resources", label: "Resources" };
  return { category: "other", label: "Other" };
}

export function groupEntries(entries: readonly SizeEntry[], executable?: string): SizeGroup[] {
  const groups = new Map<string, SizeGroup>();
  for (const entry of entries) {
    const { category, label } =
      executable !== undefined && entry.path === executable
        ? { category: "native" as const, label: `${basename(executable)} (app executable)` }
        : classify(entry.path);
    const group = groups.get(label) ?? { category, label, bytes: 0, compressed: 0, files: 0 };
    group.bytes += entry.bytes;
    group.compressed += entry.compressed;
    group.files += 1;
    groups.set(label, group);
  }
  return [...groups.values()].sort((a, b) => b.bytes - a.bytes);
}

/** Every file in a zip, read from the central directory. Handles archives without zip64 records. */
export function zipEntries(buffer: Buffer): SizeEntry[] {
  let end = -1;
  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65_557); offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      end = offset;
      break;
    }
  }
  if (end === -1) throw new Error("flyck size: not a zip archive.");
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const entries: SizeEntry[] = [];
  for (let index = 0; index < count; index++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("flyck size: damaged zip directory.");
    const compressed = buffer.readUInt32LE(offset + 20);
    const bytes = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const path = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (!path.endsWith("/")) entries.push({ path, bytes, compressed });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function walk(directory: string, root = directory, out: SizeEntry[] = []): SizeEntry[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(path, root, out);
    else {
      const bytes = statSync(path).size;
      out.push({ path: relative(root, path).split("\\").join("/"), bytes, compressed: bytes });
    }
  }
  return out;
}

function bundletool(): string[] | undefined {
  const jar = process.env.BUNDLETOOL_JAR;
  if (jar !== undefined && existsSync(jar)) return ["java", "-jar", jar];
  const which = spawnSync("which", ["bundletool"], { encoding: "utf8" });
  return which.status === 0 ? [which.stdout.trim()] : undefined;
}

/** Per-ABI download sizes from bundletool's `get-size total`, or undefined without bundletool. */
function aabDownload(aab: string): { label: string; bytes: number }[] | undefined {
  const tool = bundletool();
  if (tool === undefined) return undefined;
  const directory = mkdtempSync(join(tmpdir(), "flyck-size-"));
  try {
    const apks = join(directory, "app.apks");
    const [command, ...prefix] = tool as [string, ...string[]];
    const built = spawnSync(command, [...prefix, "build-apks", `--bundle=${aab}`, `--output=${apks}`], {
      encoding: "utf8",
    });
    if (built.status !== 0) return undefined;
    const sized = spawnSync(command, [...prefix, "get-size", "total", `--apks=${apks}`, "--dimensions=ABI"], {
      encoding: "utf8",
    });
    if (sized.status !== 0) return undefined;
    return parseGetSize(sized.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** `bundletool get-size total --dimensions=ABI` output to rows, using the MAX column. */
export function parseGetSize(output: string) {
  return output
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split(","))
    .filter((parts) => parts.length >= 3)
    .map(([abi, , max]) => ({ label: `download ${abi}`, bytes: Number(max) }));
}

function zippedSize(app: string): number | undefined {
  const directory = mkdtempSync(join(tmpdir(), "flyck-size-"));
  try {
    const zip = join(directory, "app.zip");
    const result = spawnSync("ditto", ["-c", "-k", "--keepParent", app, zip]);
    return result.status === 0 ? statSync(zip).size : undefined;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function appExecutable(app: string): string | undefined {
  const plist = join(app, "Info.plist");
  if (!existsSync(plist)) return undefined;
  const result = spawnSync("plutil", ["-extract", "CFBundleExecutable", "raw", plist], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

function appInArchive(archive: string): string {
  const applications = join(archive, "Products", "Applications");
  const app = existsSync(applications) ? readdirSync(applications).find((name) => name.endsWith(".app")) : undefined;
  if (app === undefined) throw new Error(`flyck size: ${archive} has no Products/Applications/*.app.`);
  return join(applications, app);
}

export function measure(artifact: string): SizeReport {
  const extension = extname(artifact).toLowerCase();
  if (extension === ".apk" || extension === ".aab" || extension === ".ipa") {
    const buffer = readFileSync(artifact);
    const entries = zipEntries(buffer);
    const kind = extension.slice(1) as "apk" | "aab" | "ipa";
    let executable: string | undefined;
    if (kind === "ipa") {
      const app = entries.find((entry) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(entry.path));
      const name = app?.path.split("/")[1]?.replace(/\.app$/, "");
      if (name !== undefined) executable = `Payload/${name}.app/${name}`;
    }
    const report: SizeReport = {
      artifact,
      kind: kind === "ipa" ? "ipa" : kind,
      bytes: buffer.length,
      groups: groupEntries(entries, executable),
    };
    if (kind === "aab") report.download = aabDownload(artifact);
    return report;
  }
  if (extension === ".app" || extension === ".xcarchive") {
    const app = extension === ".xcarchive" ? appInArchive(artifact) : artifact;
    const entries = walk(app);
    const zipped = zippedSize(app);
    return {
      artifact,
      kind: "app",
      bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
      groups: groupEntries(entries, appExecutable(app)),
      download: zipped === undefined ? undefined : [{ label: "zipped .app (download estimate)", bytes: zipped }],
    };
  }
  throw new Error(`flyck size: can't read ${artifact}. Pass an .apk, .aab, .ipa, .app or .xcarchive.`);
}

/** The newest release artifact under dist/release/, if any. */
export function newestArtifact(root: string): string | undefined {
  const candidates: { path: string; time: number }[] = [];
  for (const platform of ["android", "ios"]) {
    const directory = join(root, "dist", "release", platform);
    if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory)) {
      if (!/\.(apk|aab|ipa|xcarchive)$/.test(name)) continue;
      const path = join(directory, name);
      candidates.push({ path, time: statSync(path).mtimeMs });
    }
  }
  return candidates.sort((a, b) => b.time - a.time)[0]?.path;
}

export function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const categoryOrder: Category[] = ["javascript", "native", "dex", "resources", "images", "fonts", "other", "metadata"];

export function formatReport(report: SizeReport, root: string) {
  const shipped = report.groups.filter((group) => group.category !== "metadata");
  const total = shipped.reduce((sum, group) => sum + group.bytes, 0) || 1;
  const lines = [`flyck size: ${relative(root, report.artifact) || report.artifact} (${report.kind})`];
  lines.push(`  ${"file size".padEnd(44)}${formatBytes(report.bytes).padStart(11)}`);
  lines.push(`  ${"shipped content (uncompressed)".padEnd(44)}${formatBytes(total).padStart(11)}`);
  for (const row of report.download ?? [])
    lines.push(`  ${row.label.padEnd(44)}${formatBytes(row.bytes).padStart(11)}`);
  for (const category of categoryOrder) {
    const groups = report.groups.filter((group) => group.category === category);
    if (groups.length === 0) continue;
    const sum = groups.reduce((value, group) => value + group.bytes, 0);
    const share = category === "metadata" ? "" : ` ${((sum / total) * 100).toFixed(1).padStart(5)}%`;
    lines.push("", `  ${category.padEnd(44)}${formatBytes(sum).padStart(11)}${share}`);
    for (const group of groups.slice(0, 12)) {
      const files = group.files > 1 ? ` (${group.files} files)` : "";
      lines.push(`    ${(group.label + files).slice(0, 42).padEnd(42)}${formatBytes(group.bytes).padStart(11)}`);
    }
    if (groups.length > 12) lines.push(`    … ${groups.length - 12} more`);
  }
  return lines.join("\n");
}

export function size(root: string, argv: readonly string[]): number {
  let json = false;
  let artifact: string | undefined;
  for (const arg of argv) {
    if (arg === "--json") json = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(sizeUsage);
      return 0;
    } else if (arg.startsWith("-")) throw new Error(`flyck size: unknown argument "${arg}".\n${sizeUsage}`);
    else if (artifact !== undefined) throw new Error("flyck size: pass one artifact.");
    else artifact = arg;
  }
  const path = artifact === undefined ? newestArtifact(root) : join(root, artifact);
  if (path === undefined)
    throw new Error("flyck size: no artifact in dist/release/. Run flyck release first, or pass a path.");
  const target = artifact !== undefined && existsSync(artifact) ? artifact : path;
  if (!existsSync(target)) throw new Error(`flyck size: ${target} doesn't exist.`);
  const report = measure(target);
  console.log(json ? JSON.stringify(report, null, 2) : formatReport(report, root));
  return 0;
}

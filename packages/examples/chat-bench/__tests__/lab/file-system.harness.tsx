import { afterAll, beforeAll, describe, expect, it } from "nitro-ui-harness";
import {
  copy,
  download,
  exists,
  FileSystemError,
  info,
  list,
  makeDirectory,
  move,
  paths,
  readBytes,
  readText,
  remove,
  writeBytes,
  writeText,
  type DownloadProgress,
} from "@flyck/device/file-system";

// @flyck/device/file-system on the device's real storage, with downloads from
// scripts/file-server.ts on 127.0.0.1:8125. Each run works in its own folder and deletes it.

const SERVER = "http://127.0.0.1:8125";
const MIB = 1024 * 1024;
let documents = "";
let cache = "";

beforeAll(async () => {
  const run = `flyck-fs-test-${Date.now()}/`;
  documents = paths.documents + run;
  cache = paths.cache + run;
  await makeDirectory(documents, { intermediates: true });
  await makeDirectory(cache, { intermediates: true });
});

afterAll(async () => {
  await remove(documents, { recursive: true });
  await remove(cache, { recursive: true });
});

const codeOf = (error: unknown) => (error instanceof FileSystemError ? error.code : String(error));

describe("file system", () => {
  it("gives file:// directories for documents and cache", () => {
    expect(paths.documents.startsWith("file://")).toBe(true);
    expect(paths.documents.endsWith("/")).toBe(true);
    expect(paths.cache.startsWith("file://")).toBe(true);
    expect(paths.cache).not.toBe(paths.documents);
  });

  it("writes, appends and reads text in documents", async () => {
    const uri = `${documents}notes.txt`;
    await writeText(uri, "hello");
    await writeText(uri, ", wörld ✓", { append: true });
    expect(await readText(uri)).toBe("hello, wörld ✓");
    await writeText(uri, "replaced");
    expect(await readText(uri)).toBe("replaced");
  });

  it("writes and reads 1 MiB of bytes in cache, and info reports the size", async () => {
    const uri = `${cache}data.bin`;
    const bytes = new Uint8Array(MIB);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7) % 256;
    await writeBytes(uri, bytes);
    const read = new Uint8Array(await readBytes(uri));
    expect(read.length).toBe(MIB);
    expect(read[0]).toBe(0);
    expect(read[MIB - 1]).toBe(((MIB - 1) * 7) % 256);
    const about = await info(uri);
    expect(about).toMatchObject({ exists: true, isDirectory: false, size: MIB });
    expect(about.modifiedAt).toBeGreaterThan(Date.now() - 60_000);
  });

  it("lists entries sorted by name, marking directories", async () => {
    const folder = `${documents}listing/`;
    await makeDirectory(`${folder}sub`, { intermediates: true });
    await writeText(`${folder}b.txt`, "b");
    await writeText(`${folder}a.txt`, "aa");
    const entries = await list(folder);
    expect(entries.map((entry) => [entry.name, entry.isDirectory])).toEqual([
      ["a.txt", false],
      ["b.txt", false],
      ["sub", true],
    ]);
    expect(entries[0]!.size).toBe(2);
    expect(entries[2]!.uri.endsWith("/sub/")).toBe(true);
  });

  it("copies and moves, keeping content, and remove deletes", async () => {
    const source = `${documents}source.txt`;
    await writeText(source, "content");
    await copy(source, `${documents}copy.txt`);
    await move(source, `${documents}moved.txt`);
    expect(await readText(`${documents}copy.txt`)).toBe("content");
    expect(await readText(`${documents}moved.txt`)).toBe("content");
    expect(await exists(source)).toBe(false);
    await expect(copy(`${documents}copy.txt`, `${documents}moved.txt`).catch(codeOf)).resolves.toBe("exists");
    await remove(`${documents}copy.txt`);
    expect(await exists(`${documents}copy.txt`)).toBe(false);
  });

  it("reports a missing file as not-found, and a non-empty folder needs recursive", async () => {
    await expect(readText(`${documents}missing.txt`).catch(codeOf)).resolves.toBe("not-found");
    await expect(remove(`${documents}missing.txt`).catch(codeOf)).resolves.toBe("not-found");
    expect(await info(`${documents}missing.txt`)).toMatchObject({ exists: false });
    const folder = `${documents}full/`;
    await makeDirectory(folder);
    await writeText(`${folder}x.txt`, "x");
    await expect(remove(folder).catch(codeOf)).resolves.toBe("io");
    await remove(folder, { recursive: true });
    expect(await exists(folder)).toBe(false);
  });

  it("downloads 2 MiB with rising progress, and the file matches what was served", async () => {
    const progress: DownloadProgress[] = [];
    const to = `${cache}download.bin`;
    const result = await download(`${SERVER}/file.bin`, to, { onProgress: (value) => progress.push(value) }).promise;
    expect(result).toEqual({ uri: to, status: 200, size: 2 * MIB });
    expect(progress.length).toBeGreaterThan(0);
    for (let i = 1; i < progress.length; i++)
      expect(progress[i]!.loaded).toBeGreaterThanOrEqual(progress[i - 1]!.loaded);
    expect(progress.at(-1)).toEqual({ loaded: 2 * MIB, total: 2 * MIB });
    const bytes = new Uint8Array(await readBytes(to));
    expect(bytes.length).toBe(2 * MIB);
    expect(bytes[1000]).toBe(1000 % 251);
    expect(bytes[2 * MIB - 1]).toBe((2 * MIB - 1) % 251);
  });

  it("reports an unknown length as null while downloading", async () => {
    const progress: DownloadProgress[] = [];
    const result = await download(`${SERVER}/nolength.bin`, `${cache}nolength.bin`, {
      onProgress: (value) => progress.push(value),
    }).promise;
    expect(result.size).toBe(256 * 1024);
    expect(progress.some((value) => value.total === null)).toBe(true);
    expect(progress.at(-1)).toEqual({ loaded: 256 * 1024, total: 256 * 1024 });
  });

  it("cancels a download mid-way and leaves no file", async () => {
    const to = `${cache}slow.bin`;
    let started!: () => void;
    const firstBytes = new Promise<void>((resolve) => (started = resolve));
    const task = download(`${SERVER}/slow.bin`, to, { onProgress: () => started() });
    await firstBytes;
    task.cancel();
    await expect(task.promise.catch(codeOf)).resolves.toBe("cancelled");
    expect(await exists(to)).toBe(false);
  });

  it("sends request headers with a download", async () => {
    const to = `${cache}headers.txt`;
    await download(`${SERVER}/headers`, to, { headers: { "x-flyck-test": "hello header" } }).promise;
    expect(await readText(to)).toBe("hello header");
  });

  it("keeps the existing file when a download fails or is cancelled, and replaces it on success", async () => {
    const to = `${cache}kept.bin`;
    await writeText(to, "original");
    await expect(download(`${SERVER}/missing.bin`, to).promise.catch(codeOf)).resolves.toBe("http");
    expect(await readText(to)).toBe("original");
    let started!: () => void;
    const firstBytes = new Promise<void>((resolve) => (started = resolve));
    const task = download(`${SERVER}/slow.bin`, to, { onProgress: () => started() });
    await firstBytes;
    task.cancel();
    await expect(task.promise.catch(codeOf)).resolves.toBe("cancelled");
    expect(await readText(to)).toBe("original");
    await download(`${SERVER}/headers`, to, { headers: { "x-flyck-test": "replaced" } }).promise;
    expect(await readText(to)).toBe("replaced");
  });

  it("refuses to download onto a directory and leaves it as it was", async () => {
    const folder = `${cache}target-folder/`;
    await makeDirectory(folder);
    await writeText(`${folder}keep.txt`, "keep");
    await expect(download(`${SERVER}/file.bin`, folder).promise.catch(codeOf)).resolves.toBe("is-a-directory");
    expect(await readText(`${folder}keep.txt`)).toBe("keep");
  });

  it("keeps one whole value when two writes to one file overlap", async () => {
    const uri = `${documents}race.txt`;
    const a = "a".repeat(200_000);
    const b = "b".repeat(200_000);
    await Promise.all([writeText(uri, a), writeText(uri, b)]);
    const text = await readText(uri);
    expect(text === a || text === b).toBe(true);
  });

  it("refuses a copy into a missing folder or into the source itself", async () => {
    const folder = `${documents}tree/`;
    await makeDirectory(folder);
    await expect(copy(folder, `${documents}nowhere/tree`).catch(codeOf)).resolves.toBe("not-found");
    await expect(copy(folder, `${folder}inner`).catch(codeOf)).resolves.toBe("io");
  });

  it("handles names with spaces", async () => {
    const uri = `${documents}my notes.txt`;
    await writeText(uri, "spaced");
    expect(await readText(uri)).toBe("spaced");
    expect((await list(documents)).some((entry) => entry.name === "my notes.txt")).toBe(true);
  });

  it("fails a 404 with code http and the status", async () => {
    const error = await download(`${SERVER}/missing.bin`, `${cache}missing.bin`).promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FileSystemError);
    expect(error).toMatchObject({ code: "http", status: 404 });
    expect(await exists(`${cache}missing.bin`)).toBe(false);
  });
});

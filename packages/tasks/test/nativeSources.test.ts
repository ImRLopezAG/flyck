import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const kotlinDir = join(root, "android/src/main/java/com/margelo/nitro/flyck_tasks");
const read = (path: string) => readFileSync(path, "utf8");

describe("background tasks' native sources", () => {
  it("judge each iOS chunk before it touches the partial file or the destination", () => {
    const store = read(join(root, "ios/HybridTransfers.swift"));
    const finish = store.slice(store.indexOf("didFinishDownloadingTo"), store.indexOf("didCompleteWithError"));
    // Only the transfer's current generation may write: a replaced or cancelled one never does.
    expect(finish.indexOf("current(description.id, description.generation)")).toBeGreaterThan(-1);
    expect(finish.indexOf("current(description.id, description.generation)")).toBeLessThan(
      finish.indexOf("Self.receive("),
    );
    const receive = store.slice(store.indexOf("private static func receive("));
    const judged = receive.indexOf("DownloadRanges.judge(");
    expect(judged).toBeGreaterThan(-1);
    for (const write of ["partial.append(", "partial.place("]) {
      expect(receive.indexOf(write)).toBeGreaterThan(judged);
    }
    expect(store).not.toContain("removeItem(at: destination");
    const download = read(join(root, "ios/ResumableDownload.swift"));
    expect(download).toContain("replaceItemAt(destination, withItemAt: file)");
    // The range must start at the checkpoint, carry exactly its bytes, and name the same entity.
    for (const check of [
      "range.start != offset",
      "received != expected",
      "contentLength != expected",
      "validator != checkpoint.etag",
      "range.total != checkpoint.total",
    ]) {
      expect(download).toContain(check);
    }
    expect(download).toContain("unicodeScalars.allSatisfy");
    expect(store).toContain("self.current(id, description.generation) == nil");
    expect(store).toContain("launch(job.id, generation: job.generation)");
    expect(store).toContain('forHTTPHeaderField: "If-Range"');
  });

  it("validate each Android range before appending and replace the destination atomically", () => {
    const download = read(join(kotlinDir, "ResumableDownload.kt"));
    const attempt = download.slice(download.indexOf("private fun attempt()"), download.indexOf("private fun append("));
    expect(attempt.indexOf("DownloadRanges.rangeMismatch(")).toBeGreaterThan(-1);
    expect(attempt.indexOf("DownloadRanges.rangeMismatch(")).toBeLessThan(attempt.indexOf("append(connection"));
    expect(attempt).toContain('"If-Range"');
    for (const check of [
      "validator != checkpoint.etag",
      "start != checkpoint.length",
      "total != checkpoint.total",
      "end != total - 1",
      "contentLength != end - start + 1",
    ]) {
      expect(download).toContain(check);
    }
    expect(download).toContain("StandardCopyOption.ATOMIC_MOVE");
    expect(download).not.toMatch(/target\.delete\(\)/);
    expect(read(join(kotlinDir, "HybridTransfers.kt"))).not.toMatch(/target\.delete\(\)/);
  });

  it("keep the same checkpoint files and format on both platforms", () => {
    const ios = read(join(root, "ios/ResumableDownload.swift"));
    const android = read(join(kotlinDir, "ResumableDownload.kt"));
    for (const source of [ios, android]) {
      expect(source).toContain('".flyck-part"');
      expect(source).toContain('".flyck-part.json"');
    }
    for (const key of ["url", "etag", "total", "length"]) {
      expect(ios).toContain(`let ${key}:`);
      expect(android).toContain(`put("${key}"`);
    }
  });

  it("run workers in isolates off the UI thread, never on the app's runtime", () => {
    const ios = read(join(root, "ios/HybridWorkers.swift"));
    const android = read(join(kotlinDir, "HybridWorkers.kt"));
    expect(ios).toContain("JSVirtualMachine()");
    expect(ios).toContain("Thread {");
    expect(ios).not.toMatch(/DispatchQueue\.main\.sync/);
    expect(android).toContain("JavaScriptSandbox.createConnectedInstanceAsync");
    expect(android).toContain("JS_FEATURE_ISOLATE_TERMINATION");
    expect(android).toContain("JavaScriptSandbox.isSupported()");
    for (const source of [ios, android]) {
      expect(source).not.toMatch(/HeadlessJs|PatchedNitroUi|obtainRuntime|JSRuntime\(/);
    }
    // Cancelling a running job closes its isolate on Android, which stops its JavaScript.
    const from = android.indexOf("fun cancel(jobId: String)");
    const cancel = android.slice(from, android.indexOf("fun terminate(", from));
    expect(cancel).toContain("isolate?.close()");
    expect(read(join(root, "android/nitro-ui.gradle"))).toContain("androidx.javascriptengine:javascriptengine:");
  });

  it("keep the runtime running after the Activity finishes while finishInBackground work holds it", () => {
    const patch = read(join(root, "../../patches/nitro-ui-runtime@0.6.0.patch"));
    // A paused runtime queues timers and callbacks, so the work never ended and its job was lost.
    expect(patch).toContain("+    if (!NitroRuntimeHost.isRetained) runtime?.setActive(false)");
    expect(patch).toContain(
      "+    if (isChangingConfigurations || !NitroRuntimeHost.isRetained) session.runtime?.setActive(false)",
    );
    const source = read(join(kotlinDir, "HybridBackgroundTasks.kt"));
    const registry = source.slice(
      source.indexOf("internal object FinishRegistry"),
      source.indexOf("class FinishWorker"),
    );
    expect(registry.indexOf("PatchedNitroUi.retainRuntime()")).toBeGreaterThan(registry.indexOf("fun begin"));
    expect(registry.match(/PatchedNitroUi\.releaseRuntime\(\)/g)).toHaveLength(2);
  });
});

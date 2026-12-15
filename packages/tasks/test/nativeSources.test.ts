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
    // One exit path releases the hold, so ending, expiring and abandoning can't drift apart.
    expect(registry.match(/PatchedNitroUi\.releaseRuntime\(\)/g)).toHaveLength(1);
  });
});

describe("finishInBackground's Android lifetime", () => {
  const source = read(join(kotlinDir, "HybridBackgroundTasks.kt"));
  const between = (from: string, to: string) => {
    const start = source.indexOf(from);
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf(to, start);
    expect(end).toBeGreaterThan(start);
    return source.slice(start, end);
  };
  const registry = between("internal object FinishRegistry", "internal object FinishLifetime");
  const lifetime = between("internal object FinishLifetime", "class FinishWorker");
  const worker = between("class FinishWorker", "private const val CHANNEL");
  const fn = (body: string, name: string) => {
    const start = body.indexOf(`fun ${name}(`);
    expect(start).toBeGreaterThan(-1);
    const next = body.indexOf("\n  fun ", start + 1);
    const nextPrivate = body.indexOf("\n  private fun ", start + 1);
    const ends = [next, nextPrivate].filter((index) => index > -1);
    return body.slice(start, ends.length > 0 ? Math.min(...ends) : undefined);
  };

  it("ends, expires and abandons work through one exit that releases everything it holds", () => {
    for (const exit of ["end", "expire", "abandon"]) {
      expect(fn(registry, exit)).toContain(`close(token)`);
    }
    // Only an expiry reaches JavaScript: an abandoned runtime has closed and an ended one asked for it.
    expect(fn(registry, "expire")).toContain("entry.onExpire()");
    expect(fn(registry, "end")).not.toContain("onExpire");
    expect(fn(registry, "abandon")).not.toContain("onExpire");
    const close = fn(registry, "close");
    const removed = close.indexOf("entries.remove(token)");
    expect(removed).toBeGreaterThan(-1);
    // Removal first makes every later exit a no-op, so the hold is released exactly once.
    expect(close.indexOf("?: return")).toBeGreaterThan(removed);
    for (const release of [
      "entry.done.complete(Unit)",
      "entry.forget?.invoke()",
      "entry.unwatch?.invoke()",
      "PatchedNitroUi.releaseRuntime()",
    ]) {
      expect(close.indexOf(release)).toBeGreaterThan(removed);
    }
    // The expiry callback runs before the hold goes, while the runtime still runs.
    expect(close.indexOf("then(entry)")).toBeLessThan(close.indexOf("PatchedNitroUi.releaseRuntime()"));
  });

  it("abandons open work when its runtime closes instead of holding the process", () => {
    const begin = between("override fun beginFinish", "override fun endFinish");
    expect(begin).toContain("RuntimeListeners.add { FinishRegistry.abandon(token) }");
    expect(begin).toContain("FinishRegistry.setForget(token,");
    // Work that ended before its listener was stored forgets the listener at once.
    expect(fn(registry, "setForget")).toContain("if (!open) forget()");
    expect(source).toContain("override fun endFinish(token: String) = FinishRegistry.end(token)");
  });

  it("enqueues expedited work only once the app stops, and once per finish", () => {
    expect(source).not.toContain("enqueueFinish");
    const enqueues = source.match(/OneTimeWorkRequestBuilder<FinishWorker>/g);
    expect(enqueues).toHaveLength(1);
    const background = fn(registry, "background");
    expect(background.indexOf("if (entry.backgrounded) return")).toBeLessThan(
      background.indexOf("OneTimeWorkRequestBuilder<FinishWorker>"),
    );
    expect(background).toContain("PatchedNitroUi.activateRuntime()");
    expect(background).toContain("OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST");
    const watch = fn(lifetime, "watch");
    expect(watch).toContain("if (!FinishRegistry.isOpen(token)) return");
    expect(watch).toContain("isAtLeast(Lifecycle.State.STARTED)");
  });

  it("hands the wait to the Activity a configuration change starts, with a bounded fallback", () => {
    const observe = fn(lifetime, "observe");
    const stop = observe.slice(observe.indexOf("override fun onStop"));
    expect(stop.indexOf("lifecycle.removeObserver(this)")).toBeLessThan(stop.indexOf("isChangingConfigurations"));
    expect(stop).toContain("awaitReplacement(token, activity.application, activity.componentName, activity.taskId)");
    expect(stop).toContain("else FinishRegistry.background(token)");
    // An ended finish never starts observing, and its exit removes the observer it left.
    expect(observe).toContain("if (!FinishRegistry.setUnwatch(token) { lifecycle.removeObserver(observer) }) return");
    const replacement = fn(lifetime, "awaitReplacement");
    expect(replacement).toContain("activity.componentName != component || activity.taskId != taskId");
    expect(replacement).toContain("application.registerActivityLifecycleCallbacks(callbacks)");
    expect(replacement).toContain("unregisterActivityLifecycleCallbacks(callbacks)");
    expect(replacement).toContain("main.removeCallbacks(timeout)");
    expect(replacement).toContain("main.postDelayed(timeout, REPLACEMENT_MS)");
    expect(replacement.indexOf("if (!FinishRegistry.setUnwatch(token, unwatch)) return")).toBeLessThan(
      replacement.indexOf("application.registerActivityLifecycleCallbacks(callbacks)"),
    );
    expect(lifetime).toMatch(/REPLACEMENT_MS = \d/);
  });

  it("bounds the worker even where the OS sets no deadline and expires unfinished work", () => {
    expect(worker).toContain("withTimeoutOrNull(TimeUnit.MINUTES.toMillis(LIMIT_MINUTES)) { done.await() }");
    expect(worker).toContain("const val LIMIT_MINUTES = 10L");
    const run = worker.slice(worker.indexOf("override suspend fun doWork"), worker.indexOf("getForegroundInfo"));
    expect(run.indexOf("finally")).toBeLessThan(run.indexOf("if (!done.isCompleted) FinishRegistry.expire(token)"));
    // A rerun in a new process finds no open work and ends rather than waiting on lost JavaScript.
    expect(run).toContain("FinishRegistry.done(token) ?: return Result.success()");
  });
});

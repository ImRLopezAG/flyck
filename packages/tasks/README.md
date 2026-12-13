# @flyck/tasks

Background tasks, finishing work after backgrounding, isolated workers and resumable background
transfers for Flyck apps.

## Isolated workers

`createWorker` runs CPU-heavy JavaScript off the UI thread, in an isolate that shares nothing with
the app's runtime. Only JSON data crosses between them.

```ts
import { createWorker, workerSupport, WorkerError } from "@flyck/tasks";

const support = workerSupport();
if (!support.supported) console.warn(support.reason); // offer a fallback

const worker = createWorker({
  source: `
    onJob(function (input, job) {
      let hash = 0;
      for (let i = 0; i < input.text.length; i++) {
        if (i % 65536 === 0 && job.isCancelled()) return null;
        hash = (hash * 31 + input.text.charCodeAt(i)) | 0;
      }
      return { hash };
    });
  `,
});

const controller = new AbortController();
const { hash } = await worker.run<{ hash: number }>({ text }, { signal: controller.signal, timeoutMs: 5000 });
worker.terminate();
```

- **Source.** A classic script that calls `onJob(handler)` once. The handler receives the job's
  input and `{ jobId, isCancelled() }`, and returns data or a promise of data. Workers have no
  access to the app, Nitro modules, the network, timers or `import`.
- **Messages.** Input must be plain data: `null`, booleans, finite numbers, strings, arrays and
  plain objects. Functions, class instances, `Date`, `Map`, typed arrays, `NaN`, bigints and
  cycles reject with `WorkerError` code `invalid-message` before anything is posted.
- **Order.** Each worker runs one job at a time, in the order they were posted. Use several
  workers for parallelism.
- **Errors.** Each rejection is a `WorkerError` whose `code` is `unsupported`, `cancelled`,
  `timeout`, `terminated`, `invalid-message` or `failed` (the handler threw; `remoteName` is the
  thrown error's name).

| Platform | Engine                                                      | Cancel or terminate a running job                                                                                                                                                              |
| -------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS      | JavaScriptCore, a `JSVirtualMachine` on a dedicated thread  | Rejects at once and drops the result. JavaScriptCore cannot interrupt running code, so long loops should poll `job.isCancelled()`; the thread ends when the job returns (`preemptive: false`). |
| Android  | Jetpack JavaScriptEngine, a V8 isolate in WebView's sandbox | Closes the isolate, which stops the job, then starts a fresh isolate for the jobs still queued (`preemptive: true`). Globals the source set up are rebuilt.                                    |

`workerSupport()` reports `supported: false` with a reason when the native module is missing or,
on Android, when the device's WebView has no JavaScript sandbox. A sandbox that starts but lacks
promise results or isolate termination rejects the worker's jobs with `unsupported`. If the
sandbox process dies, the worker's jobs reject with `terminated`; create a new worker.

## Resumable downloads

`transfers.download` keeps a verified checkpoint beside the destination
(`<file>.flyck-part` and `<file>.flyck-part.json`) and resumes from it after a dropped connection,
a retry or an app restart:

- It resumes only when the server returns exactly the remaining range of the same entity: the
  same strong `ETag` (never a weak `W/` one), the same total length, a `Content-Range` starting at
  the checkpoint, and a body of exactly the range's length. Requests carry `If-Range`.
- When the entity changed, the server ignores ranges, or any check fails, the partial bytes are
  discarded and the download restarts from zero, so a file never mixes two versions. After three
  such restarts the download fails.
- A server without a strong `ETag` is downloaded whole, without checkpoints.
- The destination is replaced atomically, and only by a complete file of the expected length. A
  failed, cancelled or interrupted download leaves an existing destination untouched.

On Android the download streams in one request and checkpoints every 4 MiB; a cut-off download is
retried by WorkManager with backoff, up to eight attempts. On iOS the background `URLSession`
downloads Range chunks (16 MiB, doubling up to 128 MiB) and verifies each before appending it; a
failed chunk is retried from the checkpoint, up to eight times in a row.

## Migration

- Rebuild the native app: this release adds the `Workers` hybrid object and changes native
  sources (the Nitro ABI changed).
- Android adds `androidx.javascriptengine:javascriptengine:1.1.1`, which needs `minSdk` 26.
- iOS downloads that were in flight under an earlier build do not report a result; start them
  again.
- Cancelling a download, or starting it again with the same id, keeps its checkpoint, so a later
  download of the same URL into the same file resumes. Delete `<file>.flyck-part` and
  `<file>.flyck-part.json` to discard it.

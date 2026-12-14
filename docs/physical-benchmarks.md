# Comparing physical releases

Use the [list benchmark](../packages/examples/list-bench-flyck/README.md) on the same handset for both builds. Collect **60 Hz and 120 Hz separately** on each supported platform. A single cohort answers only for that device, workload and rate. The checked-in examples are synthetic test data. No physical results have been collected here.

## Capture one log per process launch

1. Install a signed, non-debuggable release of the benchmark app. Record an immutable build ID, the OS version including patch, a stable private handset alias, the hardware renderer and a workload ID covering the benchmark code, dataset, launch method and settings. Keep the workload identical across builds. Use the same power profile, orientation, brightness and background load. Let the phone cool before each series.
2. Verify the active rate during the workload using the device display trace (Android SurfaceFlinger or iOS Instruments). A panel's maximum rate alone is insufficient. Discard captures that switch rate, throttle, use software rendering or lack verifiable provenance. Keep trace evidence alongside the report. The importer relies on operator attestations.
3. Stop the process. Start a device log capture filtered to the app (Android Studio Logcat or macOS Console with the connected iPhone selected). Launch `listbenchflyck://bench?scenario=scroll&run=1` and save the process launch timestamp from the device trace in Unix milliseconds. Use the device wall clock, including milliseconds, for both launch and result. Keep the entire `BENCH_NATIVE` stream and exactly one untruncated `BENCH_RESULT` JSON line. If release logging is stripped or redacted, recover the exact result body from the app's collector POST if available, prefix it with `BENCH_RESULT `, or discard the run. Never fill missing samples with zeros.
4. Repeat with distinct run numbers for at least three cold process launches per build and cohort. Repeat with `scenario=cold` for startup alone. Save a JSON array per build, adding one object per log. Paths are relative to the manifest. This example illustrates one entry.

```json
[
  {
    "log": "scroll-1.log",
    "launchEpochMs": 1797200000123,
    "device": "lab-A",
    "physical": {
      "deviceKind": "physical",
      "osVersion": "18.2",
      "release": "build-101",
      "workload": "list-scroll-v1"
    },
    "environment": {
      "renderer": "Metal",
      "refreshHz": 60,
      "buildMode": "release",
      "debuggable": false,
      "softwareRendering": false
    }
  }
]
```

From the repository root, import each series and compare only after both imports succeed.

```sh
bun scripts/collect-physical.ts baseline/captures.json > baseline.jsonl &&
bun scripts/collect-physical.ts candidate/captures.json > candidate.jsonl &&
bun scripts/perf.ts --physical baseline.jsonl candidate.jsonl
```

## Interpret the report

Cold start measures launch to the first JS row mount. It does not establish when pixels appeared. For active scenarios the importer estimates the workload interval from result start, duration and scenario duration. It counts frames and blanks in complete native windows inside that interval, allowing 50 ms timestamp tolerance and up to 1.05 seconds for each partial edge window. Average FPS is frames divided by observed seconds. Retain raw logs for investigating gaps and edge effects.

- **0 passed** means all matching groups cleared the checks. It establishes no timing guarantee.
- **1 failed** means a median worsened by more than the larger of 5% of baseline or twice its median absolute deviation, or a candidate breached an absolute budget. Higher FPS is better. Candidate blank frames and reported redundant renders must be zero on every run. Updated bind p95 must stay below one frame at the recorded rate. Flyck scroll requires over 100 updated binds each for text and photo per run.
- **2 incomparable** means evidence was missing, invalid, mismatched or noisy. Recollect the affected series. For continuous metrics, any run more than 10% from its own series median rejects the comparison. This guard is a collection policy, not a statistical confidence interval. Blank frames and redundant renders use the absolute checks instead.

The legacy `bun scripts/perf.ts baseline.jsonl candidate.jsonl` still accepts older compatible fixtures. Physical metadata on either side enables strict checks automatically. Always pass `--physical` for release decisions so stripping metadata from both inputs cannot silently downgrade validation. Archived simulator and emulator reports cannot establish physical provenance.

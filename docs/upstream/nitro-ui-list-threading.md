# Upstream draft: list rows off the UI thread's critical path (margelo/nitro-ui)

Status: **draft, not opened.** Opening it publishes outside this repo, so it waits for the project owner.

## Problem

NitroUI 0.4.0 runs JavaScript, and therefore React's render and commit, on the UI thread:

- `nitro-ui-runtime` `JSRuntime.kt`: "A Hermes runtime confined to Android's main Looper"; every
  entry point calls `checkMainThread()`. iOS `JSRuntime.swift` and `NitroUIDispatcher` dispatch
  every runtime task to the main thread.
- Views are JSI host objects (`HybridView`, `HybridLabel`, ...) whose setters mutate the
  `UIView` / Android `View` synchronously, so a React commit is a sequence of main-thread view
  mutations.
- A native list asks for a row's content from `cellForItemAt` / `onBindViewHolder` through
  `Callback.callSync`: the row's React render, commit and Yoga layout happen inside the frame that
  shows the row.

React Native's lists do the render on a JavaScript thread and only mount on the UI thread. In the
flyck list benchmark (`docs/research/list-benchmark.md`) this is the remaining cause of dropped
frames when rows render continuously: an Xcode Time Profiler trace of a 10,000-row chat append put
68% of main-thread samples in synchronous JavaScript calls before the fixes below, and simpleperf on
the Android scripted scroll puts about 40% of the main thread in row binds.

## What flyck does today, without changing NitroUI's threading

These are in flyck (`packages/ui`) and `patches/nitro-ui-renderer@0.4.0.patch`, and are proposed for
NitroUI's own `List`:

1. **O(1) bind** (`[flyck patch]` in `List.tsx`): each cell's portal owns its state; a bind re-renders
   that cell only (it used to re-render every cell's portal).
2. **O(changed rows) snapshots**: the data source tags a single insert, the list sends only the new
   row (`applySnapshotChanges`), `getIndex()` checks the cell's bound index before building an id map,
   uniqueness uses a set kept across inserts. Appending a message to 10,000 rows no longer costs any
   pass over all rows in JavaScript, Swift or Kotlin.
3. **Render-ahead in idle frame time** (Android, `RenderAhead.kt`): after each frame in which the
   list moved (not during flings, which have GapWorker), bind the next rows in the scroll direction
   (half a viewport plus velocity x average bind time) into pooled holders until the frame budget
   runs out, at least one per frame, and hand them to RecyclerView through a `ViewCacheExtension`.
   The bind then overlaps the RenderThread's draw of the current frame instead of the next frame's
   layout. iOS gets the equivalent from `UICollectionView` cell prefetching.

They move the work in time; they cannot move it to another core.

## Proposal: a background React runtime with a main-thread mount phase

The structural fix is Fabric's split, scoped so NitroUI keeps its synchronous native API for
everything outside lists at first:

1. **Two runtimes, or one runtime on a JS thread.** React (reconciler + components) runs on a
   dedicated JavaScript thread. `NitroUIDispatcher` gains a JS-thread dispatcher; `JSRuntime` drops
   `checkMainThread()` for evaluation and keeps it only for the mount API.
2. **Mutation log instead of direct host-object mutation.** The host config
   (`NitroRendererHostConfig.ts`) records `create / setProps / insert / remove / layout` into a
   flat, typed command buffer per commit (Yoga layout can be computed on the JS thread, since
   `LayoutNode` is already a separate object per view). `resetAfterCommit` posts the buffer to the
   main thread, which applies it in one pass. Host objects become handles (ids) on the JS side.
3. **Lists bind asynchronously.** `ListView`'s renderer callback becomes
   `requestBind(cellId, itemId, index, priority)`; native shows the cell when the commit for it
   lands. Visible rows are requested at high priority before the frame; rows ahead of the viewport
   (FlashList's draw distance, biased to the scroll direction) at low priority, so they are normally
   committed before they scroll in and nothing is ever shown blank. A cell whose commit has not
   landed keeps its previous content off screen (the list lays out the declared size) rather than
   showing a placeholder.
4. **Synchronous escape hatch.** Measurement and `flushSync` for code that needs a value in the
   same frame (text measurement for self-sizing rows, a layout read in an event handler) wait on the
   JS thread with a timeout, as Fabric's synchronous `measure` does.

Order of work, each step shippable: (a) command buffer with the JS still on the main thread (no
behaviour change, measurable overhead), (b) JS thread for lists only, with list cells as the first
asynchronous roots, (c) everything else.

## Why not in flyck's patch

Step 2 changes every `HybridView` property setter on both platforms (they mutate the platform view
directly today) and the renderer's host config; step 1 changes the runtime's ownership model. That
is a renderer rewrite, not a patch on 0.4.0, and keeping it as a patch would fork NitroUI. Flyck
keeps the time-shifting fixes above, measures what remains, and proposes this design.

## Evidence

- `docs/research/list-benchmark.md`: before/after per metric; the remaining losses and their profiles.
- Android slow scroll and prepend CPU (46-48% against 9-12%): not this problem. simpleperf shows
  93% of the process's samples in the RenderThread inside the emulator's GL pipe
  (`glBufferDataSyncAEMU` -> `QemuPipeStream::commitBufferAndReadFully`), waiting for the host GPU.
  flyck draws a frame on every vsync while the scripted scroll moves (565 frames in 10 s); the React
  Native lists' JS thread runs at about 30 Hz there, so they draw about 317. Stepping flyck's
  scroll every other frame for a diagnostic run gave 8.5% CPU, matching FlashList's 7.2%.

# Upstream draft: List fixes for margelo/nitro-ui

Status: **draft, not opened.** Opening it publishes outside this repo, so it waits for the project owner.

Flyck carries these fixes in its own list, `List` from `@flyck/ui` (`packages/ui/src/List.tsx`, `packages/ui/ios/FlyckList.swift`, `packages/ui/android/src/main/java/com/margelo/nitro/flyck_ui/FlyckList.kt`). It is NitroUI's JavaScript `List` on a flyck-owned native view with the same method set as `ListView`. When NitroUI ships the fixes, flyck's `List` goes back to being NitroUI's `List` and these files are deleted.

The three behaviours were first reported by [magrinj/rn-vs-exact-chat](https://github.com/magrinj/rn-vs-exact-chat), a chat benchmark that patched nitro-ui-renderer 0.3.0 for them. That repository has no license, so none of its code is used here: flyck's list and this draft were written from its description of the problems.

## How to check them

`packages/examples/chat-bench` runs them on device:

- `__tests__/list.harness.tsx`: one test per behaviour, with a plain `List`, plus a viewport resize while anchored at the bottom.
- `__tests__/chat.harness.tsx`: the same behaviours in a 10,000-message chat (paging, arrivals, anchoring).

```bash
cd packages/examples/chat-bench
bunx nitro-ui test --platform ios
bunx nitro-ui test --platform android
```

---

## PR title

List: exact item sizes, keep the reading position across updates, and let a drag win over the anchor

## PR body

This fixes three things in `List` that a chat, or any list that pages history in above the viewport, runs into.

### 1. Exact item sizes (iOS)

**Problem.** `List` lets an item set its `height` (or `width` when horizontal), but `NativeListCollectionView` always gives the flow layout an `estimatedItemSize`. The flow layout then places every row it has not shown yet at the estimate. The content size is wrong until rows are seen, the scroll indicator drifts, and an anchor or a scroll toward unseen rows lands at the estimated position and then moves as real sizes come in. With 1,500 declared rows above an anchor, the anchor lands at `1500 × estimate` instead of the sum of the declared heights.

**Fix.** When every item in a snapshot declares its scroll-axis size, set `estimatedItemSize` to `.zero` and answer `collectionView(_:layout:sizeForItemAt:)` with the declared size (`NativeListCollectionView` becomes a `UICollectionViewDelegateFlowLayout`). As soon as one item has no declared size, go back to estimates and self-sizing. When a retained item's declared size changes, invalidate the layout, because reconfiguring a cell does not ask the delegate again. Cells with a declared size skip the self-sizing invalidation.

**Android.** RecyclerView lays out real views, so nothing moves. Only the reported scroll offset is an average-based estimate past the first row (`estimatedLead`). With every size declared, the offset can be exact: the sum of the declared sizes above the first laid-out row, rounded the way the cells round them, plus that row's distance from the padded edge.

### 2. Keep the reading position when rows change above the viewport (iOS)

**Problem.** Inserting or removing rows above the viewport, which is what loading an older page of a chat does, keeps `contentOffset` unchanged. Everything on screen moves by the height of the rows inserted or removed.

**Fix.** For a vertical list with no anchor (an anchored list is placed by its anchor), record the topmost visible row that is also in the incoming snapshot, and how far below the viewport's top edge it starts. After applying the snapshot and laying out, set the offset so that row is back at the same place. The target is absolute, not a delta, because UIKit can move or clamp the offset itself while applying.

**Hardening.** A list that has overshot an edge and is bouncing back animates toward that edge. If the rows move under the bounce, it sweeps from the new offset back to that edge, through every row just inserted. In a fast fling to the top of a loaded page this can cross thousands of rows in a few frames. So when the update comes in during such a bounce (decelerating and outside the scrollable range), stop the deceleration with `setContentOffset(contentOffset, animated: false)` first and clamp the new offset into the range. Within the range, deceleration continues from the new offset at the same speed and is left alone.

This is likely what the rn-vs-exact-chat benchmark recorded as jumps of 3,519 and 5,275 messages during very fast scrolling on its patched 0.3.0 renderer. That patch kept the row but did not handle a bounce in progress. We could not rerun the benchmark's robot scroll, so this is unconfirmed.

**Android.** `LinearLayoutManager` already keeps its first laid-out child in place through `notifyItemRange*` updates. The chat-bench harness checks this on both platforms.

### 3. A drag wins over the anchor (iOS and Android)

**Problem.** Dragging cancels the anchor (`scrollViewWillBeginDragging`, `onScrollStateChanged`), but an `anchorItem` change made while the finger is down is applied anyway. A chat that pins its newest message when one arrives then yanks the content back under the user's finger if a message arrives just as they start to drag.

**Fix.** `setAnchorItemId` keeps no anchor while a finger is on the list (`isTracking` on iOS, `SCROLL_STATE_DRAGGING` on Android). Removing the anchor still works. The app sets a new anchor once the drag ends, if it still wants one.

### 4. Stay anchored when the viewport shrinks (Android)

**Problem.** When an anchored list gets shorter (a chat composer growing, the keyboard opening), `LinearLayoutManager` keeps its first row in place and recycles rows that no longer fit. A row anchored at the bottom falls out of layout, `positionMeasuredAnchor` finds no view and does nothing, and the newest message sits below the visible area until the anchor changes. The existing "scroll the anchor into layout" step runs before measuring at the new size, while the row is still laid out.

**Fix.** After laying out at the new size, if the anchored row is not laid out, `scrollToPositionWithOffset` it back in, lay out again, then align. iOS already realigns on every `layoutSubviews`.

### Also seen: the cost of a bind

Binding one cell calls `setRevision` on the `List` component. That re-renders the List, which reconciles a portal for every live cell. In a debug build on an Android emulator, chat rows take 1–6 ms from render to commit, but the List's bind timer reports up to about 12 ms. Most of the difference is this per-bind work across all cells, not the row. Rendering only the bound cell's portal, for example with a per-slot state, would make a bind's cost independent of how many cells are alive. Separately, the slow-bind warning fired on a single GC pause. Flyck's renderer patch now warns only after five slow binds of a type, and says that debug builds run unoptimised JS.

### Also seen: cells the pool drops are never released (Android)

The JavaScript `List` keeps a slot (a portal, its React tree and the cell's native views) for every
cell id native has bound, and deletes it only when the slot's item leaves the snapshot. RecyclerView's
`RecycledViewPool` keeps 5 spare cells per view type and silently drops the rest, for example after a
jump or when render-ahead hands cells back. A dropped cell's slot then lives as long as the list. In
flyck's benchmark app this was 1,535 live Android views after a scripted scroll over 3,000 rows, and
1,343 after 40 jumps, against 113 at start. Flyck's list now tells the JavaScript side when the pool
drops a cell (the renderer is called with index -1, and the slot is deleted) and keeps 8 spare cells
per type. Afterwards the counts were 483 and 539, and memory went from 121.5 to 89.5 MB after the
scroll (one run each). An upstream fix needs a release call in the `ListView` spec.

### Tests

The device harnesses in flyck's chat-bench cover each behaviour (exact offset after a far anchor; a row's on-screen position across a 200-row insert and a 50-row removal above it; no movement after an anchor change with a finger down, then following again once it lifts). For upstream, they would move into `nitro-ui-renderer`'s List harness. Touches are simulated through a test-only `simulateTouch` on the native view, because the harness cannot touch the screen.

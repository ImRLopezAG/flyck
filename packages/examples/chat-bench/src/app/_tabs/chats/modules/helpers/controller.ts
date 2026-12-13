import { ListDataSource, type ScrollEvent, type ViewRef } from "nitro-ui-renderer";
import type { ShareAnchorView } from "@flyck/share";
import type { SendStatus } from "../../../../../lib/persist";
import type { AddOptions, ChatChange, ChatEngine, ChatRows, MessageRow, RestoredMessage } from "./engine";

/** The list's bottom anchor. See ChatController.pinBottom for why the alignment alternates. */
export type BottomAnchor = { type: keyof ChatRows; key: string; alignment: number };

/** How close, in points, the list's bottom must be to the end of its content to count as "at the bottom". */
const BOTTOM_SLOP = 80;
/** The List's contentPadding. */
export const LIST_PADDING = { top: 6, bottom: 8 } as const;

/**
 * Drives the native List from a ChatEngine: owns the data source, applies pages and arrivals,
 * keeps the bottom anchor, and knows whether the reader is at the bottom.
 */
export class ChatController {
  readonly source: ListDataSource<ChatRows>;
  /** Off in tests that deliver messages themselves. */
  autoIncoming = true;
  /** Off in tests that load pages themselves. */
  autoPaging = true;
  /** Called when a message is long-pressed, with the bubble's view; the screen shows its actions. */
  onMessagePress: ((row: MessageRow, view: ShareAnchorView) => void) | undefined;
  /** How many pages have been applied, for tests. */
  pages = 0;
  private anchor: BottomAnchor | undefined;
  private flip = false;
  private readonly listeners = new Set<() => void>();
  private readonly rowViews = new Map<string, ViewRef>();
  private listBox: ViewRef | null = null;
  private viewportHeight = 0;
  private pagingReady = false;
  private pageScheduled = false;
  private offset = 0;
  /** Space above the rows beyond LIST_PADDING, such as a navigation bar the list scrolls under. */
  private topInset = 0;

  constructor(readonly engine: ChatEngine) {
    // Rows never change once made, so a retained row is equal by identity: no rebinding on a page.
    this.source = new ListDataSource<ChatRows>({
      isContentEqualByType: {
        day: (a, b) => a.data === b.data,
        text: (a, b) => a.data === b.data,
        photo: (a, b) => a.data === b.data,
        voice: (a, b) => a.data === b.data,
      },
    });
    this.source.replaceData(engine.items());
    this.anchor = { ...engine.lastMessageItem, alignment: 1 };
  }

  // ---------- anchor, as an external store for React ----------
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getAnchor = () => this.anchor;

  private setAnchor(anchor: BottomAnchor | undefined) {
    this.anchor = anchor;
    for (const listener of this.listeners) listener();
  }

  /** Scrolls a row of the window into place (alignment 0 is the top), or releases the list. */
  anchorTo(row: { type: keyof ChatRows; key: string; alignment: number } | undefined) {
    this.setAnchor(row);
  }

  /**
   * Pins the newest message to the bottom. List re-anchors only when the anchor prop changes, so
   * pinning the same row again nudges its alignment by a sub-pixel amount.
   */
  pinBottom() {
    this.flip = !this.flip;
    this.setAnchor({ ...this.engine.lastMessageItem, alignment: this.flip ? 0.999999 : 1 });
  }

  // ---------- geometry ----------
  attachList(view: ViewRef | null) {
    this.listBox = view;
    this.viewportHeight = 0;
  }

  /** Called once the first frame is on screen: the first layout binds the top rows before the
   * anchor scrolls to the bottom, and that must not load a page nobody asked for. */
  startPaging() {
    this.pagingReady = true;
  }

  trackRow(key: string, view: ViewRef) {
    this.rowViews.set(key, view);
  }
  untrackRow(key: string, view: ViewRef) {
    if (this.rowViews.get(key) === view) this.rowViews.delete(key);
  }
  /** The on-screen frame of a message row, if it is laid out. */
  rowFrame(key: string) {
    return this.rowViews.get(key)?.getFrameInWindow();
  }
  listFrame() {
    return this.listBox?.getFrameInWindow();
  }

  private viewport() {
    if (this.viewportHeight <= 0) this.viewportHeight = this.listFrame()?.height ?? 0;
    return this.viewportHeight > 0 ? this.viewportHeight : 800;
  }
  /** The list's top padding beyond LIST_PADDING.top, which it scrolls under a translucent bar with. */
  setTopInset(inset: number) {
    this.topInset = inset;
  }

  /** The keyboard or a rotation changed the list's height. */
  invalidateViewport() {
    this.viewportHeight = 0;
  }

  /** The List's onScroll. */
  readonly onScroll = (event: ScrollEvent) => {
    this.offset = event.contentOffset.y;
  };

  /**
   * Whether the reader is at the newest message: the list's bottom edge is near the end of its
   * content. Every row's height is exact, so the content height is known without asking native.
   * (Row frames can't tell: Android keeps scrolled-off cells cached with their last frame.)
   */
  isAtBottom(): boolean {
    const content = LIST_PADDING.top + this.topInset + this.engine.contentHeight + LIST_PADDING.bottom;
    // Measured now, not cached: the list grows after the first frame when the tab bar hides.
    this.invalidateViewport();
    return this.offset + this.viewport() >= content - BOTTOM_SLOP;
  }

  // ---------- updates ----------
  private apply(change: ChatChange) {
    if (change.kind === "replace") this.source.replaceData(change.items);
    else if (change.kind === "update") this.source.updateItem(change.index, change.item);
    else if (change.kind === "append") {
      for (const item of change.items) this.source.insertItem(this.source.itemCount, item);
    }
  }

  /** A row at window `index` was bound to a cell: load a page when it is near an edge. */
  bound(index: number) {
    if (!this.autoPaging || !this.pagingReady || this.pageScheduled) return;
    const edge = this.engine.edgeNear(index, this.viewport());
    if (edge === undefined) return;
    this.pageScheduled = true;
    // The data source must not change while the list is binding a cell.
    setTimeout(() => {
      this.pageScheduled = false;
      this.loadPage(edge);
    }, 0);
  }

  loadPage(edge: "older" | "newer") {
    const change = edge === "older" ? this.engine.pageOlder() : this.engine.pageNewer();
    if (change.kind !== "none") this.pages++;
    this.apply(change);
  }

  /** Publish one snapshot and one anchor after the database read, regardless of backlog size. */
  restoreSent(messages: ReadonlyMap<string, RestoredMessage>) {
    const ids = this.engine.restoreSent(messages);
    if (ids.size > 0) {
      this.source.replaceData(this.engine.items());
      this.pinBottom();
    }
    return ids;
  }

  /**
   * Adds a message and returns its row id. The list follows it when the reader is at the bottom
   * or sent it.
   */
  add(me: boolean, text: string, options?: AddOptions): number {
    const follow = me || this.isAtBottom();
    this.apply(this.engine.add(me, text, follow, options));
    if (follow) this.pinBottom();
    return this.engine.lastAddedId;
  }

  /** Shows a sent message's new status: its ticks, or the failed mark. */
  setStatus(id: number, status: SendStatus) {
    this.apply(this.engine.setStatus(id, status));
  }

  /** Shows how much of a sent photo or video has uploaded; `undefined` when done. */
  setProgress(id: number, progress: number | undefined) {
    this.apply(this.engine.setProgress(id, progress));
  }

  receive() {
    this.add(false, this.engine.nextIncomingText());
  }
}

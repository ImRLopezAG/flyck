import { onIncomingShare, takeIncomingShare, type IncomingShare } from "@flyck/share";
import { createStore, useSelector } from "flyck/store";
import { useEffect } from "react";

// What another app shared to Flyck Chat (Android's share sheet; see @flyck/share's FINDINGS.md
// for iOS), until the user picks a chat for it in the "Share to…" screen.

/** The share waiting for a chat, wrapped so the store holds `undefined` as a value. */
export const incomingShareStore = createStore<{ share: IncomingShare | undefined }>({ share: undefined });

const set = (share: IncomingShare | undefined) => incomingShareStore.setState(() => ({ share }));

/** The share waiting for a chat, re-rendering when one arrives or is sent. */
export function useIncomingShare(): IncomingShare | undefined {
  return useSelector(incomingShareStore, (state) => state.share);
}

/** Done with the waiting share: it was sent, or the user closed the screen. */
export const clearIncomingShare = () => set(undefined);

/** Puts a share in place, as one from another app would arrive; for tests. */
export const receiveShare = (share: IncomingShare) => set(share);

/**
 * Opens "Share to…" for the share that launched the app and for each one that arrives while it
 * runs. Rendered once, by the root.
 */
export function useIncomingShares(open: () => void) {
  useEffect(() => {
    const first = takeIncomingShare();
    if (first !== undefined) {
      set(first);
      open();
    }
    return onIncomingShare((share) => {
      set(share);
      open();
    });
  }, [open]);
}

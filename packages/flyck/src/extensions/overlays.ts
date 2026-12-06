import type { ExtensionOverlay } from "./define";

export function orderedOverlays(overlays: readonly ExtensionOverlay[]): ExtensionOverlay[] {
  return [...overlays].sort((left, right) => left.layer - right.layer);
}

// feature events — begin
/** Feature summaries shared with optional observers; never credentials or receipts. */
export type InstrumentationEvent =
  /** A settled session change. */
  | { type: "auth"; status: "loading" | "signedIn" | "signedOut"; userId?: string; expiresAt?: number }
  /** The first displayed variant of an experiment. */
  | { type: "exposure"; experiment: string; variant: string; adapter: string }
  /** A purchase lifecycle event, containing only product metadata. */
  | { type: "purchase"; name: string; properties: Record<string, string> };
const featureObservers = new Set<(event: InstrumentationEvent) => void>();
export function observeInstrumentation(observer: (event: InstrumentationEvent) => void) {
  featureObservers.add(observer);
  return () => {
    featureObservers.delete(observer);
  };
}
export function publishInstrumentation(event: InstrumentationEvent) {
  for (const observer of featureObservers) observer(event);
}
// feature events — end

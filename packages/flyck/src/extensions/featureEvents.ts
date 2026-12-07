/**
 * Events optional packages report for telemetry to pick up, so neither side imports the other:
 * `@flyck/flags` reports the first variant of an experiment a user is shown, and
 * `@flyck/purchases` reports purchase outcomes.
 */

/** A user was shown an experiment's variant. */
export interface ExposureEvent {
  experiment: string;
  variant: string;
  /** The adapter the assignment came from. */
  adapter: string;
}

const exposureObservers = new Set<(event: ExposureEvent) => void>();

/** Calls `observer` with each exposure; telemetry subscribes so exposure needs no app code. */
export function observeExposure(observer: (event: ExposureEvent) => void): () => void {
  exposureObservers.add(observer);
  return () => {
    exposureObservers.delete(observer);
  };
}

export function publishExposure(event: ExposureEvent) {
  for (const observer of exposureObservers) observer(event);
}

type PurchaseListener = (name: string, properties: Record<string, string>) => void;
const purchaseListeners = new Set<PurchaseListener>();

/** Calls `listener` with each purchase event's name and properties. Returns a function that stops. */
export function observePurchases(listener: PurchaseListener): () => void {
  purchaseListeners.add(listener);
  return () => {
    purchaseListeners.delete(listener);
  };
}

export function publishPurchase(name: string, properties: Record<string, string>) {
  for (const listener of purchaseListeners) listener(name, properties);
}

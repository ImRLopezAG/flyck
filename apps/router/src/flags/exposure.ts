/** A user was shown an experiment's variant. */
export interface ExposureEvent {
  experiment: string;
  variant: string;
  /** The adapter the assignment came from. */
  adapter: string;
}

const observers = new Set<(event: ExposureEvent) => void>();

/** Calls `observer` with each exposure; telemetry subscribes so exposure needs no app code. */
export function observeExposure(observer: (event: ExposureEvent) => void): () => void {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
}

export function publishExposure(event: ExposureEvent) {
  for (const observer of observers) observer(event);
}

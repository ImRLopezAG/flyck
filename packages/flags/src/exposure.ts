import { publishExposure, type ExposureEvent } from "flyck/kit";

export type { ExposureEvent };

/** Reports that a user was shown an experiment's variant; telemetry records it with no app code. */
export function reportExposure(event: ExposureEvent) {
  publishExposure({ experiment: event.experiment, variant: event.variant, adapter: event.adapter });
}

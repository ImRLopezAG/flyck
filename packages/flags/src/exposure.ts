import { publishInstrumentation, type InstrumentationEvent } from "flyck/kit";

/** An experiment exposure: which variant of which experiment the user saw, and from which adapter. */
export type ExposureEvent = Omit<Extract<InstrumentationEvent, { type: "exposure" }>, "type">;

/** Reports that a user was shown an experiment's variant; telemetry records it with no app code. */
export function reportExposure(event: ExposureEvent) {
  publishInstrumentation({
    type: "exposure",
    experiment: event.experiment,
    variant: event.variant,
    adapter: event.adapter,
  });
}

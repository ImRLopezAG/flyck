import { publishInstrumentation } from "flyck/kit";

/** Reports a purchase event; telemetry records it with no app code. */
export function reportPurchase(name: string, properties: Record<string, string>) {
  publishInstrumentation({ type: "purchase", name, properties });
}

import { publishPurchase } from "flyck/kit";

/** Reports a purchase event; telemetry records it with no app code. */
export function reportPurchase(name: string, properties: Record<string, string>) {
  publishPurchase(name, properties);
}

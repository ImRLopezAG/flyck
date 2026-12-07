// Temporary until each feature's plugin injects its public registration entry.
import "../flags/register";
import "../purchases/register";
import "../theme/register";
import "../devtools/register";

// telemetry — begin
// Bridge the in-tree features until their packages publish directly to the shared bus.
import { observeExposure } from "../flags/exposure";
import { observePurchases } from "../purchases/events";
import { publishInstrumentation } from "../router/instrumentation";
observeExposure((event) => publishInstrumentation({ type: "exposure", ...event }));
observePurchases((name, properties) => publishInstrumentation({ type: "purchase", name, properties }));
// telemetry — end

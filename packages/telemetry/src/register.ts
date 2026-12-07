import "./index";
import { defineExtension } from "flyck/kit";
defineExtension({
  name: "@flyck/telemetry",
  devtools: { panels: ["Telemetry"] },
  routeOptions: ["telemetry"],
  rootOptions: ["telemetry"],
});

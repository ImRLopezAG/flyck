import { applySplash, type CliModule } from "flyck/cli-kit";
import { planTelemetry } from "./telemetry";
import { runSourcemaps } from "./sourcemaps";
export const defaultPlugin = "@flyck/telemetry/plugin";
export const setup: CliModule["setup"] = [
  {
    name: "telemetry",
    run: (root) => {
      const plan = planTelemetry(root);
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];
export const commands: CliModule["commands"] = [
  {
    name: "sourcemaps",
    description: "Upload composed Hermes maps and native debug symbols.",
    run: (_root, argv) => runSourcemaps(argv),
  },
];
export const generated: CliModule["generated"] = () => [
  {
    kind: "block",
    file: "android/app/src/main/AndroidManifest.xml",
    start: "<!-- flyck telemetry: begin -->",
    end: "<!-- flyck telemetry: end -->",
  },
  {
    kind: "block",
    file: "android/app/build.gradle.kts",
    start: "// telemetry-adapters — begin",
    end: "// telemetry-adapters — end",
  },
];
